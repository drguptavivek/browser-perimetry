import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PatientRecord, TestRecord } from '../domain';
import { currentUser } from './auth';
import { offlineDb } from './schema';
import { getTestBundle, listTestsForPatient } from './store';

const user = { userId: 'user-1', username: 'tech', role: 'technician' as const, siteId: 'site-1' };
const patient = (id: string, siteId = 'site-1'): PatientRecord => ({ id, siteId, uhid: `UH-${id}`, name: `Patient ${id}`, age: 40, sex: 'female', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
const testRecord = (id: string, patientId: string): TestRecord => ({ id, patientId, testDate: '2026-01-01', technicianId: user.userId, deviceId: 'device-1', sessionCheckId: 'check-1', eye: 'OD', nearCorrection: false, fixationTarget: 'standard', gridVariant: '24-2', omittedPoints: [], viewingDistanceMm: 350, backgroundFraction: 0.05, cMaxDevice: 19, cF: 0.2, anchorStatus: 'ok', anchorPresentations: 1, blindSpotXy: { x: 15, y: -1 }, blindSpotStatus: 'mapped', reliable: true, flCount: 0, flTotal: 1, fpCount: 0, fpTotal: 1, fnCount: 0, fnTotal: 1, pauses: 0, abortReason: null, grossField: null, rangeLimited: false, fullscreenStatus: 'unavailable', tier: 'GREEN', priority: false, durationS: 1, appVersion: 'test', configVersion: 'test', syncStatus: 'synced', startedAt: '2026-01-01T00:00:00.000Z', completedAt: '2026-01-01T00:00:01.000Z' });

async function reset(): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.tables, async () => { for (const table of db.tables) await table.clear(); });
	await db.kv.put({ key: 'authSession', value: { user, expiresAt: new Date(Date.now() + 60_000).toISOString() } });
	await db.credentials.put({ ...user, passwordHash: 'hash', cachedAt: new Date().toISOString(), revoked: false });
}

beforeEach(async () => { vi.stubGlobal('navigator', { onLine: true }); await reset(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('auth response access boundaries', () => {
	it.each([401, 403])('clears the active session and credential on HTTP %s', async (status) => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status })));
		await expect(currentUser()).resolves.toBeNull();
		expect(await offlineDb().kv.get('authSession')).toBeUndefined();
		expect(await offlineDb().credentials.get(user.userId)).toBeUndefined();
	});

	it('surfaces server errors instead of falling back to a cached session', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })));
		await expect(currentUser()).rejects.toThrow('500');
		expect(await offlineDb().kv.get('authSession')).toBeDefined();
	});

	it('surfaces malformed auth responses instead of trusting cached identity', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ user: { id: user.userId } }), { status: 200 })));
		await expect(currentUser()).rejects.toThrow('malformed');
	});

	it('uses the cached session only for a transport failure', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network down')));
		await expect(currentUser()).resolves.toEqual({ user, offline: true });
	});
});

describe('site-scoped cached test access', () => {
	it('allows setup for a locally registered patient not yet present on the server', async () => {
		await offlineDb().patients.put(patient('new-local'));
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
		await expect(listTestsForPatient('new-local')).resolves.toEqual([]);
	});
	it('loads server-authorized history before a remote patient has been cached', async () => {
		const remote = testRecord('remote-test', 'remote-patient');
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify([remote]))));
		await expect(listTestsForPatient('remote-patient')).resolves.toEqual([remote]);
	});
	it('does not return a local test when its patient belongs to another site', async () => {
		const db = offlineDb();
		await db.patients.put(patient('other', 'site-2'));
		await db.tests.put(testRecord('cross-site-test', 'other'));
		vi.stubGlobal('navigator', { onLine: false });
		await expect(getTestBundle('cross-site-test')).resolves.toBeUndefined();
		await expect(listTestsForPatient('other')).resolves.toEqual([]);
	});

	it('fails closed when a cached test has no cached patient', async () => {
		await offlineDb().tests.put(testRecord('orphan-test', 'missing'));
		vi.stubGlobal('navigator', { onLine: false });
		await expect(listTestsForPatient('missing')).resolves.toEqual([]);
	});

	it('does not fall back to local tests after an HTTP authorization failure', async () => {
		const db = offlineDb();
		await db.patients.put(patient('p1'));
		await db.tests.put(testRecord('local-test', 'p1'));
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
		await expect(listTestsForPatient('p1')).rejects.toThrow('403');
	});
});
