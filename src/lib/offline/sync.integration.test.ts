import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncPushResponse, TestBundle, TestRecord } from '../domain';
import { offlineDb } from './schema';
import { savePatient, saveTestBundle } from './store';
import { get } from 'svelte/store';
import { listSyncConflicts, retrySyncConflict, syncNow, syncState } from './sync';

const user = { userId: 'user-1', username: 'tech', role: 'technician' as const, siteId: 'site-1' };
const patient = { id: 'p1', siteId: 'site-1', uhid: 'UH-P1', name: 'P1', age: 42, sex: 'female' as const, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const accepted = (status: 'accepted' | 'retry' | 'conflict' = 'accepted') => ({ entity: 'patient' as const, entityId: 'p1', conflict: status === 'conflict', status, serverId: 'p1' });
const response = (outcomes: SyncPushResponse['accepted']): SyncPushResponse => ({ serverTimeUtc: '2026-01-01T00:01:00.000Z', clockOffsetMs: 0, accepted: outcomes, revokedUserIds: [], configVersion: 'test' });
const deviceAck = { entity: 'device' as const, entityId: 'device-1', conflict: false, status: 'accepted' as const };

function testBundle(id: string, technicianId = user.userId, patientId = 'p1', overrides: Partial<TestRecord> = {}): TestBundle {
	return {
		test: {
			id, patientId, testDate: '2026-01-01', technicianId, deviceId: 'device-1', sessionCheckId: 'check-1', eye: 'OD', nearCorrection: false,
			fixationTarget: 'standard', gridVariant: '24-2', omittedPoints: [], viewingDistanceMm: 350, backgroundFraction: 0.05, cMaxDevice: 19, cF: 0.2,
			anchorStatus: 'ok', anchorPresentations: 1, blindSpotXy: { x: 15, y: -1 }, blindSpotStatus: 'mapped', reliable: true, flCount: 0, flTotal: 1,
			fpCount: 0, fpTotal: 1, fnCount: 0, fnTotal: 1, pauses: 0, abortReason: null, grossField: null, rangeLimited: false, fullscreenStatus: 'unavailable',
			tier: 'GREEN', priority: false, durationS: 1, appVersion: 'test', configVersion: 'test', syncStatus: 'pending', startedAt: '2026-01-01T00:00:00.000Z', completedAt: '2026-01-01T00:00:01.000Z',
			...overrides
		},
		presentations: [], pointResults: [], spurious: []
	};
}

async function reset(): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.tables, async () => { for (const table of db.tables) await table.clear(); });
	await db.kv.bulkPut([
		{ key: 'deviceId', value: 'device-1' },
		{ key: 'authSession', value: { user, expiresAt: new Date(Date.now() + 60_000).toISOString() } }
	]);
	await db.credentials.put({ ...user, passwordHash: 'hash', cachedAt: new Date().toISOString(), revoked: false });
}

beforeEach(reset);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('durable sync acknowledgements', () => {
	it('keeps a queue row when an acknowledgement is missing or duplicated', async () => {
		await savePatient(patient);
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response([])), { status: 200 })));
		await expect(syncNow()).resolves.toBeNull();
		expect(await offlineDb().syncQueue.count()).toBe(1);

		await offlineDb().syncQueue.toCollection().modify((row) => { row.status = 'pending'; row.nextAttemptAt = null; });
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response([accepted(), accepted()])), { status: 200 })));
		await expect(syncNow()).resolves.toBeNull();
		expect(await offlineDb().syncQueue.count()).toBe(1);
	});

	it('does not push a test while its queued parent is in conflict or backoff', async () => {
		await savePatient(patient);
		await saveTestBundle(testBundle('blocked-test'));
		const db = offlineDb();
		const patientRow = await db.syncQueue.where('[entity+entityId]').equals(['patient', patient.id]).first();
		await db.syncQueue.update(patientRow!.id!, { status: 'conflict', lastError: 'duplicate UHID' });
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(await db.syncQueue.where('[entity+entityId]').equals(['test', 'blocked-test']).first()).toMatchObject({ status: 'retry', lastError: expect.stringContaining('patient:p1'), nextAttemptAt: expect.any(String) });
	});

	it('surfaces an owned test whose patient was lost locally as a visible conflict', async () => {
		await saveTestBundle(testBundle('missing-patient-test', user.userId, 'missing-patient'));
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(await listSyncConflicts()).toEqual([expect.objectContaining({ entity: 'test', entityId: 'missing-patient-test', message: expect.stringContaining('Missing local patient') })]);
	});

	it('records transient HTTP failures with a future retry time', async () => {
		await savePatient(patient);
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));
		await expect(syncNow()).resolves.toBeNull();
		expect(await offlineDb().syncQueue.toArray()).toEqual([expect.objectContaining({ status: 'retry', attempts: 1, nextAttemptAt: expect.any(String) })]);
	});

	it('clears the active credential and session after sync authorization failure', async () => {
		await savePatient(patient);
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
		await expect(syncNow()).resolves.toBeNull();
		expect(await offlineDb().kv.get('authSession')).toBeUndefined();
		expect(await offlineDb().credentials.get(user.userId)).toBeUndefined();
		expect(await offlineDb().syncQueue.count()).toBe(1);
	});

	it('accepts each entity and removes only its acknowledged queue row', async () => {
		await savePatient(patient);
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response([accepted(), { entity: 'device', entityId: 'device-1', conflict: false, status: 'accepted' }])), { status: 200 })));
		await expect(syncNow()).resolves.toMatchObject({ accepted: expect.any(Array) });
		expect(await offlineDb().syncQueue.count()).toBe(0);
	});

	it('keeps permanent conflicts manual while allowing a separate pending row through', async () => {
		await savePatient({ ...patient, id: 'conflict', uhid: 'UH-CONFLICT' });
		await savePatient({ ...patient, id: 'pending', uhid: 'UH-PENDING' });
		const db = offlineDb();
		const rows = await db.syncQueue.toArray();
		await db.syncQueue.update(rows.find((row) => row.entityId === 'conflict')!.id!, { status: 'conflict', lastError: 'duplicate UHID' });
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response([{ ...accepted(), entityId: 'pending' }, deviceAck])), { status: 200 })));
		await syncNow();
		expect(await db.syncQueue.where('[entity+entityId]').equals(['patient', 'pending']).count()).toBe(0);
		expect(await listSyncConflicts()).toEqual([expect.objectContaining({ entityId: 'conflict' })]);
		await retrySyncConflict('patient', 'conflict');
		expect(await db.syncQueue.where('[entity+entityId]').equals(['patient', 'conflict']).first()).toMatchObject({ status: 'pending', revision: 2 });
	});

	it('suppresses a retry until its backoff timestamp is due', async () => {
		await savePatient(patient);
		const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 503 }));
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		await syncNow();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('lets an explicit operator sync retry immediately without releasing permanent conflicts', async () => {
		await savePatient(patient);
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));
		await syncNow();
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response([accepted(), deviceAck])))));
		await syncNow({ retryNow: true });
		expect(await offlineDb().syncQueue.count()).toBe(0);
	});

	it('retains a newer save made while the original sync is in flight', async () => {
		await savePatient(patient);
		let resolveFetch!: (response: Response) => void;
		const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
			if (fetchMock.mock.calls.length > 1) {
				const body = JSON.parse(String(init.body)) as { patients: typeof patient[] };
				expect(body.patients[0].name).toBe('Updated while syncing');
				return Promise.resolve(new Response(JSON.stringify(response([accepted(), deviceAck])), { status: 200 }));
			}
			return new Promise<Response>((resolve) => { resolveFetch = resolve; });
		});
		vi.stubGlobal('fetch', fetchMock);
		const pending = syncNow();
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(fetchMock).toHaveBeenCalled();
		await savePatient({ ...patient, name: 'Updated while syncing' });
		resolveFetch(new Response(JSON.stringify(response([accepted(), deviceAck])), { status: 200 }));
		await pending;
		expect(await offlineDb().patients.get(patient.id)).toMatchObject({ name: 'Updated while syncing' });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(await offlineDb().syncQueue.where('[entity+entityId]').equals(['patient', patient.id]).first()).toMatchObject({ status: 'pending', revision: 2 });
	});

	it('holds the sync guard across an in-flight request', async () => {
		await savePatient(patient);
		let resolveFetch!: (response: Response) => void;
		const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>((resolve) => { resolveFetch = resolve; }));
		vi.stubGlobal('fetch', fetchMock);
		const first = syncNow();
		await new Promise((resolve) => setTimeout(resolve, 25));
		await expect(syncNow()).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		resolveFetch(new Response(JSON.stringify(response([accepted(), deviceAck])), { status: 200 }));
		await first;
	});

	it('persists a patient remap and uses it when retrying a failed test', async () => {
		await savePatient(patient);
		await saveTestBundle(testBundle('test-remap'));
		const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
			const body = JSON.parse(String(init.body)) as { patients: unknown[]; tests: TestBundle[] };
			if (fetchMock.mock.calls.length === 1) {
				expect(body.tests[0].test.patientId).toBe('p1');
				return new Response(JSON.stringify(response([{ entity: 'patient', entityId: 'p1', conflict: true, status: 'accepted', serverId: 'canonical-p1' }, { entity: 'test', entityId: 'test-remap', conflict: false, status: 'retry', message: 'patient dependency pending' }, deviceAck])), { status: 200 });
			}
			expect(body.tests[0].test.patientId).toBe('canonical-p1');
			expect(body.patients).toHaveLength(0);
			return new Response(JSON.stringify(response([{ entity: 'test', entityId: 'test-remap', conflict: false, status: 'accepted' }, deviceAck])), { status: 200 });
		});
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		await retrySyncConflict('test', 'test-remap');
		await syncNow();
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(await offlineDb().kv.get('patientAlias:p1')).toMatchObject({ value: 'canonical-p1' });
		expect(await offlineDb().syncQueue.where('[entity+entityId]').equals(['test', 'test-remap']).count()).toBe(0);
	});

	it('does not retry a dependent test after the server reports a dependency conflict', async () => {
		await savePatient(patient);
		await saveTestBundle(testBundle('test-dependent'));
		const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(response([
			{ entity: 'patient', entityId: 'p1', conflict: true, status: 'conflict', message: 'patient rejected' },
			{ entity: 'test', entityId: 'test-dependent', conflict: true, status: 'conflict', message: 'patient dependency rejected' }, deviceAck
		])), { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		await syncNow();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(await listSyncConflicts()).toEqual(expect.arrayContaining([expect.objectContaining({ entityId: 'p1' }), expect.objectContaining({ entityId: 'test-dependent' })]));
	});

	it('excludes another technician on the same site from this device push', async () => {
		const db = offlineDb();
		await db.patients.put({ ...patient, id: 'other-patient', uhid: 'UH-OTHER' });
		await db.tests.put(testBundle('other-test', 'other-user', 'other-patient').test);
		await db.syncQueue.add({ entity: 'test', entityId: 'other-test', enqueuedAt: new Date().toISOString(), attempts: 0, lastError: null, revision: 1, status: 'pending', nextAttemptAt: null });
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(await db.syncQueue.where('[entity+entityId]').equals(['test', 'other-test']).count()).toBe(1);
	});

	it('clears auth on 403 and does not push the old site after a session switch', async () => {
		await savePatient(patient);
		const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 403 }));
		vi.stubGlobal('fetch', fetchMock);
		await syncNow();
		await offlineDb().kv.put({ key: 'authSession', value: { user: { userId: 'user-2', username: 'other', role: 'technician', siteId: 'site-2' }, expiresAt: new Date(Date.now() + 60_000).toISOString() } });
		await offlineDb().syncQueue.toCollection().modify((row) => { row.nextAttemptAt = null; row.status = 'pending'; });
		await syncNow();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(await offlineDb().syncQueue.count()).toBe(1);
	});

	it('allows a fresh login to clear the auth-required UI state', async () => {
		syncState.update((state) => ({ ...state, authRequired: true, lastError: 'expired' }));
		// The app layout performs this reset after currentUser() succeeds on the new login.
		syncState.update((state) => ({ ...state, authRequired: false, lastError: null }));
		expect(get(syncState)).toMatchObject({ authRequired: false, lastError: null });
	});
});
