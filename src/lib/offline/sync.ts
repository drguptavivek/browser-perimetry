/** Durable, push-only synchronisation for the browser store. */
import { writable } from 'svelte/store';
import type { PatientRecord, SessionCheckRecord, SyncEntityOutcome, SyncPushRequest, SyncPushResponse, TestBundle } from '../domain';
import { clearActiveAuth, getCachedUser } from './auth';
import { offlineDb, type SyncQueueItem } from './schema';
import { getDeviceId, isOnline, setKv } from './store';

const CONFIG_VERSION_KEY = 'configVersion';
const CLOCK_OFFSET_KEY = 'clockOffsetMs';
const AUTO_SYNC_INTERVAL_MS = 60_000;
const MAX_BATCH_ENTITIES = 100;
const MAX_RETRY_DELAY_MS = 30 * 60_000;

export interface SyncState { online: boolean; syncing: boolean; lastSyncAt: string | null; unsynced: number; lastError: string | null; authRequired: boolean; }
export interface SyncConflict { entity: SyncQueueItem['entity']; entityId: string; message: string | null; attempts: number; }

function initialSyncState(): SyncState { return { online: isOnline(), syncing: false, lastSyncAt: null, unsynced: 0, lastError: null, authRequired: false }; }
export const syncState = writable<SyncState>(initialSyncState());

export function buildSyncPushRequest(deviceId: string, clientTimeUtc: string, patients: PatientRecord[], sessionChecks: SessionCheckRecord[], tests: TestBundle[]): SyncPushRequest {
	return { deviceId, clientTimeUtc, patients, sessionChecks, tests };
}

function revision(item: SyncQueueItem): number { return item.revision ?? 1; }
function status(item: SyncQueueItem): SyncQueueItem['status'] { return item.status ?? 'pending'; }
function isDue(item: SyncQueueItem, now = Date.now()): boolean {
	if (status(item) === 'conflict') return false;
	if (!item.nextAttemptAt) return true;
	const at = Date.parse(item.nextAttemptAt);
	return !Number.isFinite(at) || at <= now;
}
function retryDelay(attempts: number): number { return Math.min(MAX_RETRY_DELAY_MS, 1_000 * 2 ** Math.min(attempts, 10)); }
function key(entity: SyncQueueItem['entity'], entityId: string): string { return `${entity}:${entityId}`; }
function isNetworkFailure(error: unknown): boolean { return error instanceof TypeError || (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError'); }

async function refreshUnsyncedCount(): Promise<void> {
	const user = await getCachedUser();
	const rows = await offlineDb().tests.toArray();
	const unsynced = user ? rows.filter((t) => t.syncStatus !== 'synced' && t.technicianId === user.userId).length : 0;
	syncState.update((s) => ({ ...s, unsynced }));
}

function parseResponse(raw: unknown, expected: Set<string>, deviceId: string): SyncPushResponse {
	if (!raw || typeof raw !== 'object') throw new Error('sync response is not an object');
	const body = raw as Record<string, unknown>;
	if (typeof body.serverTimeUtc !== 'string' || typeof body.clockOffsetMs !== 'number' || !Number.isFinite(body.clockOffsetMs) || typeof body.configVersion !== 'string' || !Array.isArray(body.accepted) || !Array.isArray(body.revokedUserIds) || body.revokedUserIds.some((id) => typeof id !== 'string')) throw new Error('sync response is malformed');
	const seen = new Set<string>();
	const allExpected = new Set(expected);
	allExpected.add(key('device', deviceId));
	const accepted: SyncEntityOutcome[] = [];
	for (const rawOutcome of body.accepted) {
		if (!rawOutcome || typeof rawOutcome !== 'object') throw new Error('sync acknowledgement is malformed');
		const outcome = rawOutcome as Record<string, unknown>;
		if (!['patient', 'session_check', 'test', 'device'].includes(String(outcome.entity)) || typeof outcome.entityId !== 'string' || typeof outcome.conflict !== 'boolean' || !['accepted', 'retry', 'conflict'].includes(String(outcome.status))) throw new Error('sync acknowledgement is malformed');
		if (outcome.message !== undefined && typeof outcome.message !== 'string') throw new Error('sync acknowledgement message is malformed');
		if (outcome.serverId !== undefined && typeof outcome.serverId !== 'string') throw new Error('sync acknowledgement serverId is malformed');
		const parsed = outcome as unknown as SyncEntityOutcome;
		const k = key(parsed.entity, parsed.entityId);
		if (!allExpected.has(k)) throw new Error(`unexpected sync acknowledgement: ${k}`);
		if (seen.has(k)) throw new Error(`duplicate sync acknowledgement: ${k}`);
		seen.add(k); accepted.push(parsed);
	}
	for (const k of allExpected) if (!seen.has(k)) throw new Error(`missing sync acknowledgement: ${k}`);
	return { serverTimeUtc: body.serverTimeUtc, clockOffsetMs: body.clockOffsetMs, accepted, revokedUserIds: body.revokedUserIds as string[], configVersion: body.configVersion };
}

type Snapshot = { row: SyncQueueItem; value: PatientRecord | SessionCheckRecord | TestBundle };

async function applyResponse(body: SyncPushResponse, snapshots: SyncQueueItem[], testIds: string[], capturedUserId: string): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.syncQueue, db.tests, db.credentials, db.kv, async () => {
		for (const snapshot of snapshots) {
			if (snapshot.id === undefined) continue;
			const outcome = body.accepted.find((a) => a.entity === snapshot.entity && a.entityId === snapshot.entityId);
			const current = await db.syncQueue.get(snapshot.id);
			if (!outcome || !current || revision(current) !== revision(snapshot)) continue;
			if (outcome.status === 'accepted') await db.syncQueue.delete(snapshot.id);
			else {
				const attempts = (current.attempts ?? 0) + 1;
				await db.syncQueue.update(snapshot.id, { status: outcome.status, attempts, lastError: outcome.message ?? (outcome.status === 'conflict' ? 'Server rejected this record' : 'Server asked to retry'), nextAttemptAt: outcome.status === 'retry' ? new Date(Date.now() + retryDelay(attempts)).toISOString() : null });
			}
		}
		for (const id of testIds) {
			const outcome = body.accepted.find((a) => a.entity === 'test' && a.entityId === id);
			const snapshot = snapshots.find((q) => q.entity === 'test' && q.entityId === id);
			const current = snapshot?.id === undefined ? undefined : await db.syncQueue.get(snapshot.id);
			if (snapshot && current && revision(current) !== revision(snapshot)) continue;
			if (outcome?.status === 'accepted') await db.tests.update(id, { syncStatus: outcome.conflict ? 'conflict' : 'synced' });
			else if (outcome?.status === 'conflict') await db.tests.update(id, { syncStatus: 'conflict' });
		}
		for (const id of body.revokedUserIds) await db.credentials.delete(id);
		for (const outcome of body.accepted) {
			if (outcome.entity === 'patient' && outcome.serverId && outcome.serverId !== outcome.entityId) await db.kv.put({ key: `patientAlias:${outcome.entityId}`, value: outcome.serverId });
		}
	});
	if (body.revokedUserIds.includes(capturedUserId)) {
		await clearActiveAuth(capturedUserId);
		const after = await getCachedUser();
		if (!after || after.userId === capturedUserId) syncState.update((s) => ({ ...s, authRequired: true, lastError: 'Your account is no longer authorised. Sign in again.' }));
	}
	const active = await getCachedUser();
	if (active && active.userId !== capturedUserId) syncState.update((s) => ({ ...s, authRequired: false }));
	await Promise.all([setKv(CLOCK_OFFSET_KEY, body.clockOffsetMs), setKv(CONFIG_VERSION_KEY, body.configVersion)]);
}

async function updateFailures(snapshots: SyncQueueItem[], state: SyncQueueItem['status'], message: string): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.syncQueue, db.tests, async () => {
		for (const snapshot of snapshots) {
			if (snapshot.id === undefined) continue;
			const current = await db.syncQueue.get(snapshot.id);
			if (!current || revision(current) !== revision(snapshot)) continue;
			const attempts = (current.attempts ?? 0) + 1;
			await db.syncQueue.update(snapshot.id, { status: state, attempts, lastError: message, nextAttemptAt: state === 'retry' ? new Date(Date.now() + retryDelay(attempts)).toISOString() : null });
			if (state === 'conflict' && snapshot.entity === 'test') await db.tests.update(snapshot.entityId, { syncStatus: 'conflict' });
		}
	});
}

async function markConflict(row: SyncQueueItem, message: string): Promise<void> {
	if (row.id === undefined) return;
	const db = offlineDb();
	await db.transaction('rw', db.syncQueue, db.tests, async () => {
		const current = await db.syncQueue.get(row.id);
		if (!current || revision(current) !== revision(row)) return;
		await db.syncQueue.update(row.id, { status: 'conflict', attempts: (current.attempts ?? 0) + 1, lastError: message, nextAttemptAt: null });
		if (row.entity === 'test') await db.tests.update(row.entityId, { syncStatus: 'conflict' });
	});
}

async function defer(row: SyncQueueItem, message: string): Promise<void> {
	if (row.id === undefined) return;
	const db = offlineDb();
	await db.transaction('rw', db.syncQueue, async () => {
		const current = await db.syncQueue.get(row.id);
		if (!current || revision(current) !== revision(row)) return;
		const attempts = (current.attempts ?? 0) + 1;
		await db.syncQueue.update(row.id!, { status: 'retry', attempts, lastError: message, nextAttemptAt: new Date(Date.now() + retryDelay(attempts)).toISOString() });
	});
}

type Classification = { owned: boolean; missing?: string };
async function classify(row: SyncQueueItem, user: NonNullable<Awaited<ReturnType<typeof getCachedUser>>>, deviceId: string): Promise<Classification> {
	const db = offlineDb();
	if (row.entity === 'patient') {
		const value = await db.patients.get(row.entityId);
		return value ? { owned: value.siteId === user.siteId } : { owned: true, missing: `Missing local patient ${row.entityId}` };
	}
	if (row.entity === 'session_check') {
		const value = await db.sessionChecks.get(row.entityId);
		return value ? { owned: value.technicianId === user.userId && value.deviceId === deviceId } : { owned: true, missing: `Missing local session check ${row.entityId}` };
	}
	const test = await db.tests.get(row.entityId);
	if (!test) return { owned: true, missing: `Missing local test ${row.entityId}` };
	if (test.technicianId !== user.userId || test.deviceId !== deviceId) return { owned: false };
	const patient = await db.patients.get(test.patientId);
	if (!patient || patient.siteId !== user.siteId) return { owned: true, missing: `Missing local patient ${test.patientId} for test ${test.id}` };
	return { owned: true };
}

async function readSnapshot(rows: SyncQueueItem[], user: NonNullable<Awaited<ReturnType<typeof getCachedUser>>>, deviceId: string): Promise<{ snapshots: Snapshot[]; stale: boolean }> {
	const db = offlineDb();
	return db.transaction('r', [db.syncQueue, db.patients, db.sessionChecks, db.tests, db.presentations, db.pointResults, db.spurious, db.kv], async () => {
		const snapshots: Snapshot[] = [];
		for (const row of rows) {
			if (row.id === undefined) return { snapshots: [], stale: true };
			const current = await db.syncQueue.get(row.id);
			if (!current || revision(current) !== revision(row) || !isDue(current)) return { snapshots: [], stale: true };
			if (row.entity === 'patient') {
				const value = await db.patients.get(row.entityId);
				if (!value || value.siteId !== user.siteId) return { snapshots: [], stale: true };
				snapshots.push({ row: current, value });
			} else if (row.entity === 'session_check') {
				const value = await db.sessionChecks.get(row.entityId);
				if (!value || value.technicianId !== user.userId || value.deviceId !== deviceId) return { snapshots: [], stale: true };
				snapshots.push({ row: current, value });
			} else {
				const test = await db.tests.get(row.entityId);
				if (!test || test.technicianId !== user.userId || test.deviceId !== deviceId) return { snapshots: [], stale: true };
				const patient = await db.patients.get(test.patientId);
				if (!patient || patient.siteId !== user.siteId) return { snapshots: [], stale: true };
				const alias = await db.kv.get(`patientAlias:${test.patientId}`);
				const [presentations, pointResults, spurious] = await Promise.all([
					db.presentations.where('testId').equals(test.id).sortBy('seq'),
					db.pointResults.where('testId').equals(test.id).toArray(),
					db.spurious.where('testId').equals(test.id).toArray()
				]);
				const patientId = typeof alias?.value === 'string' ? alias.value : test.patientId;
				snapshots.push({ row: current, value: { test: patientId === test.patientId ? test : { ...test, patientId }, presentations, pointResults, spurious } });
			}
		}
		return { snapshots, stale: false };
	});
}

let syncing = false;

export async function syncNow(options: { retryNow?: boolean } = {}): Promise<SyncPushResponse | null> {
	if (syncing) return null;
	// Hold this guard across the complete finite drain, including every await.
	syncing = true;
	syncState.update((s) => ({ ...s, syncing: true, online: isOnline() }));
	let lastBody: SyncPushResponse | null = null;
	let cycleError: string | null = null;
	try {
		const deviceId = await getDeviceId();
		const user = await getCachedUser();
		if (!deviceId || !user) { await refreshUnsyncedCount(); return null; }
		const db = offlineDb();
		if (options.retryNow) {
			for (const row of await db.syncQueue.where('status').equals('retry').toArray()) {
				await retrySyncConflict(row.entity, row.entityId);
			}
		}
		const historic = (await db.tests.where('syncStatus').equals('conflict').toArray()).filter((test) => test.technicianId === user.userId && test.deviceId === deviceId);
		for (const test of historic) {
			await db.transaction('rw', db.syncQueue, async () => {
				const existing = await db.syncQueue.where('[entity+entityId]').equals(['test', test.id]).first();
				if (!existing) await db.syncQueue.add({ entity: 'test', entityId: test.id, enqueuedAt: new Date().toISOString(), attempts: 1, lastError: 'Previous sync conflict', revision: 1, status: 'conflict', nextAttemptAt: null });
			});
		}
		// This finite set is the work for this invocation. New or revised rows wait for the next invocation.
		const allQueue = await db.syncQueue.toArray();
		const initial = allQueue.filter((row) => isDue(row));
		const pending = new Set(initial.map((row) => row.id).filter((id): id is number => id !== undefined));
		// Keep non-due rows in this lookup so a dependent cannot skip a conflict or backoff parent.
		const initialByKey = new Map(allQueue.map((row) => [key(row.entity, row.entityId), row]));

		while (pending.size) {
			const active = await getCachedUser();
			if (!active || active.userId !== user.userId || active.siteId !== user.siteId) break;
			const candidates = initial.filter((row) => row.id !== undefined && pending.has(row.id));
			let selected: SyncQueueItem[] = [];
			for (const row of candidates.filter((candidate) => candidate.entity === 'test')) {
				const result = await classify(row, user, deviceId);
				if (!result.owned) { pending.delete(row.id!); continue; }
				if (result.missing) { await markConflict(row, result.missing); pending.delete(row.id!); continue; }
				selected = [row];
				break;
			}
			if (!selected.length) {
				for (const row of candidates.filter((candidate) => candidate.entity !== 'test')) {
					const result = await classify(row, user, deviceId);
					if (!result.owned) { pending.delete(row.id!); continue; }
					if (result.missing) { await markConflict(row, result.missing); pending.delete(row.id!); continue; }
					selected.push(row);
					if (selected.length >= MAX_BATCH_ENTITIES) break;
				}
			}
			if (!selected.length) break;

			const primary = selected.find((row) => row.entity === 'test');
			if (primary) {
				let blocked = false;
				const visitedTests = new Set<string>();
				const testsToInspect: SyncQueueItem[] = [primary];
				while (testsToInspect.length && !blocked) {
					const testRow = testsToInspect.shift()!;
					if (visitedTests.has(testRow.entityId)) continue;
					visitedTests.add(testRow.entityId);
					const test = await db.tests.get(testRow.entityId);
					if (!test) { await markConflict(testRow, `Missing local test ${testRow.entityId}`); blocked = true; break; }
					const dependencyKeys = [key('patient', test.patientId), key('session_check', test.sessionCheckId)];
					if (test.repeatOfTestId) dependencyKeys.push(key('test', test.repeatOfTestId));
					for (const dependencyKey of dependencyKeys) {
						const queued = initialByKey.get(dependencyKey);
						const [dependencyEntity, dependencyId] = dependencyKey.split(':') as [SyncQueueItem['entity'], string];
						const liveUnqueued = !queued ? await db.syncQueue.where('[entity+entityId]').equals([dependencyEntity, dependencyId]).first() : undefined;
						if (!queued && !liveUnqueued) continue;
						if (!queued && liveUnqueued) {
							await defer(primary, `Waiting for dependency ${dependencyKey}`);
							pending.delete(primary.id!);
							blocked = true;
							break;
						}
						if (queued?.id === primary.id) continue;
						// A dependency accepted earlier in this drain has no live queue row and must not be resent.
						const dependency = queued?.id === undefined ? undefined : await db.syncQueue.get(queued.id);
						if (!dependency) continue;
						const dependencyResult = await classify(dependency, user, deviceId);
						if (!dependencyResult.owned || dependencyResult.missing || !isDue(dependency)) {
							if (dependencyResult.missing) await markConflict(dependency, dependencyResult.missing);
							await defer(primary, `Waiting for dependency ${dependencyKey}`);
							pending.delete(primary.id!);
							blocked = true;
							break;
						}
						if (!selected.some((row) => row.id === dependency.id)) selected.unshift(dependency);
						if (dependency.entity === 'test') testsToInspect.push(dependency);
					}
				}
				if (blocked) { selected = []; continue; }
			}

			const read = await readSnapshot(selected, user, deviceId);
			for (const row of selected) if (row.id !== undefined) pending.delete(row.id);
			if (read.stale) continue;
			const snapshots = read.snapshots.map((snapshot) => snapshot.row);
			const patients = read.snapshots.filter((snapshot) => snapshot.row.entity === 'patient').map((snapshot) => snapshot.value as PatientRecord);
			const checks = read.snapshots.filter((snapshot) => snapshot.row.entity === 'session_check').map((snapshot) => snapshot.value as SessionCheckRecord);
			const bundles = read.snapshots.filter((snapshot) => snapshot.row.entity === 'test').map((snapshot) => snapshot.value as TestBundle);
			const expected = new Set([...patients.map((p) => key('patient', p.id)), ...checks.map((c) => key('session_check', c.id)), ...bundles.map((b) => key('test', b.test.id))]);
			const controller = new AbortController();
			const timeout = setTimeout(() => controller.abort(), 30_000);
			try {
				const response = await fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(buildSyncPushRequest(deviceId, new Date().toISOString(), patients, checks, bundles)), signal: controller.signal });
				if (response.status === 401 || response.status === 403) {
					await clearActiveAuth(user.userId);
					const active = await getCachedUser();
					if (!active || active.userId === user.userId) syncState.update((s) => ({ ...s, authRequired: true }));
					await updateFailures(snapshots, 'retry', `Sync authorisation expired (${response.status}). Sign in again.`);
					throw new Error('Sync authorisation expired. Sign in again.');
				}
				if (!response.ok) {
					const message = `sync failed with status ${response.status}`;
					cycleError = message;
					await updateFailures(snapshots, response.status >= 500 || response.status === 408 || response.status === 429 ? 'retry' : 'conflict', message);
					syncState.update((s) => ({ ...s, lastError: message }));
					continue;
				}
				const body = parseResponse(await response.json(), expected, deviceId);
				await applyResponse(body, snapshots, bundles.map((bundle) => bundle.test.id), user.userId);
				lastBody = body;
				const failure = body.accepted.find((outcome) => outcome.status !== 'accepted');
				if (failure) cycleError = failure.message ?? 'Some records still require sync recovery.';
				syncState.update((s) => ({ ...s, lastSyncAt: new Date().toISOString(), lastError: s.authRequired ? s.lastError : cycleError }));
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				const authError = message === 'Sync authorisation expired. Sign in again.';
				if (!authError) await updateFailures(snapshots, 'retry', isNetworkFailure(error) ? 'Network unavailable' : message);
				syncState.update((s) => ({ ...s, lastError: message }));
				break;
			} finally {
				clearTimeout(timeout);
			}
		}
		await refreshUnsyncedCount();
		return lastBody;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		syncState.update((s) => ({ ...s, lastError: message }));
		return lastBody;
	} finally {
		syncing = false;
		syncState.update((s) => ({ ...s, syncing: false }));
	}
}

export async function listSyncConflicts(): Promise<SyncConflict[]> {
	const user = await getCachedUser();
	const deviceId = await getDeviceId();
	if (!user || !deviceId) return [];
	const db = offlineDb();
	const rows = await db.syncQueue.where('status').equals('conflict').toArray();
	const conflicts: SyncConflict[] = [];
	for (const item of rows) {
		if (item.entity === 'patient') {
			const value = await db.patients.get(item.entityId);
			if (!value || value.siteId !== user.siteId) continue;
		} else if (item.entity === 'session_check') {
			const value = await db.sessionChecks.get(item.entityId);
			if (!value || value.technicianId !== user.userId || value.deviceId !== deviceId) continue;
		} else {
			const test = await db.tests.get(item.entityId);
			if (!test || test.technicianId !== user.userId || test.deviceId !== deviceId) continue;
		}
		conflicts.push({ entity: item.entity, entityId: item.entityId, message: item.lastError, attempts: item.attempts ?? 0 });
	}
	return conflicts;
}

export async function retrySyncConflict(entity: SyncQueueItem['entity'], entityId: string): Promise<void> {
	const user = await getCachedUser();
	const deviceId = await getDeviceId();
	if (!user || !deviceId) return;
	const db = offlineDb();
	await db.transaction('rw', db.syncQueue, db.patients, db.sessionChecks, db.tests, async () => {
		const item = await db.syncQueue.where('[entity+entityId]').equals([entity, entityId]).first();
		if (!item?.id || !['conflict', 'retry'].includes(status(item))) return;
		let owned = true;
		if (entity === 'patient') { const value = await db.patients.get(entityId); owned = !!value && value.siteId === user.siteId; }
		else if (entity === 'session_check') { const value = await db.sessionChecks.get(entityId); owned = !!value && value.technicianId === user.userId && value.deviceId === deviceId; }
		else { const value = await db.tests.get(entityId); const patient = value ? await db.patients.get(value.patientId) : undefined; owned = !!value && !!patient && value.technicianId === user.userId && value.deviceId === deviceId && patient.siteId === user.siteId; }
		if (!owned) return;
		await db.syncQueue.update(item.id, { status: 'pending', nextAttemptAt: null, lastError: null, revision: revision(item) + 1 });
		if (entity === 'test') await db.tests.update(entityId, { syncStatus: 'pending' });
	});
}

let autoSyncInterval: ReturnType<typeof setInterval> | null = null;
export function startAutoSync(): () => void {
	if (typeof window === 'undefined') return () => {};
	const onOnline = (): void => { syncState.update((s) => ({ ...s, online: true })); void syncNow(); };
	const onOffline = (): void => syncState.update((s) => ({ ...s, online: false }));
	window.addEventListener('online', onOnline); window.addEventListener('offline', onOffline);
	if (autoSyncInterval === null) autoSyncInterval = setInterval(() => { if (navigator.onLine !== false) void syncNow(); }, AUTO_SYNC_INTERVAL_MS);
	void refreshUnsyncedCount(); if (navigator.onLine !== false) void syncNow();
	return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); if (autoSyncInterval !== null) { clearInterval(autoSyncInterval); autoSyncInterval = null; } };
}
