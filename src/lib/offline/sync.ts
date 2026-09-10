/**
 * Push-only sync: everything this device produced (patients it registered, checks and tests it ran)
 * goes to the server; the only things pulled back are revoked credentials and the approved config
 * version (see ARCHITECTURE.md "Offline model"). `buildSyncPushRequest` is a pure function so the
 * request shape can be unit-tested without touching IndexedDB or the network (see sync.test.ts).
 */
import { writable } from 'svelte/store';
import type { PatientRecord, SessionCheckRecord, SyncPushRequest, SyncPushResponse, TestBundle } from '../domain';
import { offlineDb } from './schema';
import { getDeviceId, isOnline, setKv, unsyncedTestCount } from './store';

const CONFIG_VERSION_KEY = 'configVersion';
const CLOCK_OFFSET_KEY = 'clockOffsetMs';
const AUTO_SYNC_INTERVAL_MS = 60_000;

export interface SyncState {
	online: boolean;
	syncing: boolean;
	lastSyncAt: string | null;
	unsynced: number;
	lastError: string | null;
}

function initialSyncState(): SyncState {
	return {
		online: isOnline(),
		syncing: false,
		lastSyncAt: null,
		unsynced: 0,
		lastError: null
	};
}

/** Reactive sync status. Subscribe with `$syncState` in a component. */
export const syncState = writable<SyncState>(initialSyncState());

/** Pure request builder — no IndexedDB or network access, so it is directly unit-testable. */
export function buildSyncPushRequest(
	deviceId: string,
	clientTimeUtc: string,
	patients: PatientRecord[],
	sessionChecks: SessionCheckRecord[],
	tests: TestBundle[]
): SyncPushRequest {
	return { deviceId, clientTimeUtc, patients, sessionChecks, tests };
}

async function refreshUnsyncedCount(): Promise<void> {
	const unsynced = await unsyncedTestCount();
	syncState.update((s) => ({ ...s, unsynced }));
}

async function loadBundle(id: string): Promise<TestBundle | undefined> {
	const db = offlineDb();
	const test = await db.tests.get(id);
	if (!test) return undefined;
	const [presentations, pointResults, spurious] = await Promise.all([
		db.presentations.where('testId').equals(id).sortBy('seq'),
		db.pointResults.where('testId').equals(id).toArray(),
		db.spurious.where('testId').equals(id).toArray()
	]);
	return { test, presentations, pointResults, spurious };
}

let syncing = false;

/**
 * Pushes everything queued since the last sync. Safe to call repeatedly (an in-flight run is
 * skipped) and idempotent on retry: the server acknowledges existing ids without duplicating them,
 * and the local queue is only cleared after a successful response, so a failed push is retried
 * verbatim next time rather than silently dropped.
 */
export async function syncNow(): Promise<SyncPushResponse | null> {
	if (syncing) return null;
	if (!isOnline()) return null;
	const deviceId = await getDeviceId();
	if (!deviceId) return null; // no device check has run yet on this browser; nothing to attribute pushes to

	syncing = true;
	syncState.update((s) => ({ ...s, syncing: true }));
	try {
		const db = offlineDb();
		const queue = await db.syncQueue.toArray();
		if (queue.length === 0) {
			await refreshUnsyncedCount();
			return null;
		}

		const patientIds = [...new Set(queue.filter((q) => q.entity === 'patient').map((q) => q.entityId))];
		const sessionCheckIds = [...new Set(queue.filter((q) => q.entity === 'session_check').map((q) => q.entityId))];
		const testIds = [...new Set(queue.filter((q) => q.entity === 'test').map((q) => q.entityId))];

		const [patients, sessionChecks, tests] = await Promise.all([
			Promise.all(patientIds.map((id) => db.patients.get(id))),
			Promise.all(sessionCheckIds.map((id) => db.sessionChecks.get(id))),
			Promise.all(testIds.map((id) => loadBundle(id)))
		]);

		const request = buildSyncPushRequest(
			deviceId,
			new Date().toISOString(),
			patients.filter((p): p is PatientRecord => !!p),
			sessionChecks.filter((c): c is SessionCheckRecord => !!c),
			tests.filter((t): t is TestBundle => !!t)
		);

		const res = await fetch('/api/sync', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(request)
		});
		if (!res.ok) throw new Error(`sync failed with status ${res.status}`);
		const body = (await res.json()) as SyncPushResponse;

		await applyResponse(body, testIds);

		// The whole queue snapshot taken above has now been accounted for (accepted or, for entities
		// the server didn't echo back, still fine to drop since the server is idempotent on retry).
		await db.syncQueue.bulkDelete(queue.map((q) => q.id!));

		syncState.update((s) => ({ ...s, lastSyncAt: new Date().toISOString(), lastError: null }));
		await refreshUnsyncedCount();
		return body;
	} catch (err) {
		syncState.update((s) => ({ ...s, lastError: err instanceof Error ? err.message : String(err) }));
		return null;
	} finally {
		syncing = false;
		syncState.update((s) => ({ ...s, syncing: false }));
	}
}

async function applyResponse(body: SyncPushResponse, pushedTestIds: string[]): Promise<void> {
	const db = offlineDb();
	const conflicted = new Set(
		body.accepted.filter((a) => a.entity === 'test' && a.conflict).map((a) => a.entityId)
	);
	await Promise.all(
		pushedTestIds.map((id) => db.tests.update(id, { syncStatus: conflicted.has(id) ? 'conflict' : 'synced' }))
	);
	if (body.revokedUserIds.length) await db.credentials.bulkDelete(body.revokedUserIds);
	await Promise.all([setKv(CLOCK_OFFSET_KEY, body.clockOffsetMs), setKv(CONFIG_VERSION_KEY, body.configVersion)]);
}

let autoSyncInterval: ReturnType<typeof setInterval> | null = null;

/**
 * Syncs on the `online` event and every 60 s while online. Returns a cleanup function (e.g. for a
 * component's `onDestroy`); calling `startAutoSync` again while already running is a no-op interval-wise.
 */
export function startAutoSync(): () => void {
	if (typeof window === 'undefined') return () => {};

	const onOnline = (): void => {
		syncState.update((s) => ({ ...s, online: true }));
		void syncNow();
	};
	const onOffline = (): void => {
		syncState.update((s) => ({ ...s, online: false }));
	};

	window.addEventListener('online', onOnline);
	window.addEventListener('offline', onOffline);
	if (autoSyncInterval === null) {
		autoSyncInterval = setInterval(() => {
			if (navigator.onLine) void syncNow();
		}, AUTO_SYNC_INTERVAL_MS);
	}

	void refreshUnsyncedCount();
	if (navigator.onLine) void syncNow();

	return () => {
		window.removeEventListener('online', onOnline);
		window.removeEventListener('offline', onOffline);
		if (autoSyncInterval !== null) {
			clearInterval(autoSyncInterval);
			autoSyncInterval = null;
		}
	};
}
