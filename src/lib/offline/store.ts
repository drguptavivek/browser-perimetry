/**
 * Typed CRUD helpers over the Dexie store (`schema.ts`). The device never mirrors the server (see
 * ARCHITECTURE.md "Offline model"): reads that can be served online prefer the network and fall back
 * to whatever this device has cached; writes always land in Dexie first and enqueue a sync-queue entry
 * so `sync.ts` can push them later. Device records are local telemetry only (see domain.ts
 * `SyncPushRequest` — it carries patients/sessionChecks/tests but no devices) and are never queued.
 */
import { ulid } from 'ulid';
import type {
	DeviceRecord,
	PatientRecord,
	PointResultRow,
	PresentationRow,
	SessionCheckRecord,
	SpuriousResponseRow,
	TestBundle,
	TestRecord
} from '../domain';
import { offlineDb, UNSYNCED_TEST_LIMIT, RETAIN_SYNCED_DAYS, type SyncQueueItem } from './schema';

const DEVICE_ID_KEY = 'deviceId';

function nowIso(): string {
	return new Date().toISOString();
}

export function isOnline(): boolean {
	return typeof navigator === 'undefined' || navigator.onLine;
}

/** Enqueues an entity for the next sync push, unless it's already queued (avoids duplicate pushes). */
async function enqueue(entity: SyncQueueItem['entity'], entityId: string): Promise<void> {
	const db = offlineDb();
	const existing = await db.syncQueue.where({ entity, entityId }).first();
	if (existing) return;
	await db.syncQueue.add({ entity, entityId, enqueuedAt: nowIso(), attempts: 0, lastError: null });
}

// -- patients --

export async function savePatient(p: PatientRecord): Promise<void> {
	await offlineDb().patients.put(p);
	await enqueue('patient', p.id);
}

export async function getPatient(id: string): Promise<PatientRecord | undefined> {
	return offlineDb().patients.get(id);
}

export async function searchPatients(q: string): Promise<PatientRecord[]> {
	const needle = q.trim().toLowerCase();
	if (!needle) return [];
	const all = await offlineDb().patients.toArray();
	return all.filter((p) => p.uhid.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle));
}

/** Online lookup by UHID first (site-scoped, authoritative), falling back to this device's cache. */
export async function findPatientByUhid(uhid: string): Promise<PatientRecord | undefined> {
	if (isOnline()) {
		try {
			const res = await fetch(`/api/patients?uhid=${encodeURIComponent(uhid)}`);
			if (res.ok) {
				const rows = (await res.json()) as PatientRecord[];
				if (rows.length > 0) return rows[0];
			}
		} catch {
			/* offline or unreachable; fall through to the local cache */
		}
	}
	return offlineDb().patients.where('uhid').equals(uhid).first();
}

// -- session checks --

/** Most recent session check on this device whose gamma match passed (measured, not reused), or undefined. */
export async function latestSessionCheckForDevice(deviceId: string, displayId?: string): Promise<SessionCheckRecord | undefined> {
	const rows = await offlineDb().sessionChecks.where('deviceId').equals(deviceId).toArray();
	return rows
		.filter((r) => (!displayId || r.displayId === displayId) && r.gammaSource !== 'reused' && Number.isFinite(r.gammaUsed) && r.gammaUsed >= 1.6 && r.gammaUsed <= 2.8)
		.sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
}

export async function saveSessionCheck(c: SessionCheckRecord): Promise<void> {
	await offlineDb().sessionChecks.put(c);
	await enqueue('session_check', c.id);
}

// -- tests --

export async function saveTestBundle(b: TestBundle): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', [db.tests, db.presentations, db.pointResults, db.spurious, db.syncQueue], async () => {
		if (b.test.repeatOfTestId) {
			const original = await db.tests.get(b.test.repeatOfTestId);
			const existingRepeat = await db.tests.filter((t) => t.repeatOfTestId === b.test.repeatOfTestId && t.id !== b.test.id).first();
			if (!original || original.repeatOfTestId || existingRepeat || original.patientId !== b.test.patientId || original.eye !== b.test.eye || original.testDate !== b.test.testDate) {
				throw new Error('Only one linked gross recovery is allowed for an original same-eye test');
			}
		}
		await db.tests.put(b.test);
		if (b.presentations.length) await db.presentations.bulkAdd(b.presentations);
		if (b.pointResults.length) await db.pointResults.bulkAdd(b.pointResults);
		if (b.spurious.length) await db.spurious.bulkAdd(b.spurious);
		await enqueue('test', b.test.id);
	});
}

async function readLocalBundle(id: string, test: TestRecord): Promise<TestBundle> {
	const db = offlineDb();
	const [presentations, pointResults, spurious] = await Promise.all([
		db.presentations.where('testId').equals(id).sortBy('seq'),
		db.pointResults.where('testId').equals(id).toArray(),
		db.spurious.where('testId').equals(id).toArray()
	]);
	return {
		test,
		presentations: presentations as PresentationRow[],
		pointResults: pointResults as PointResultRow[],
		spurious: spurious as SpuriousResponseRow[]
	};
}

/** Local bundle first (this device may have run the test itself); falls back to the server. */
export async function getTestBundle(id: string): Promise<TestBundle | undefined> {
	const test = await offlineDb().tests.get(id);
	if (test) return readLocalBundle(id, test);
	if (isOnline()) {
		try {
			const res = await fetch(`/api/tests/${encodeURIComponent(id)}`);
			if (res.ok) return (await res.json()) as TestBundle;
		} catch {
			/* not found locally and the server is unreachable */
		}
	}
	return undefined;
}

/** Merges this device's local tests with the site's online record, deduped by id (local copy wins). */
export async function listTestsForPatient(patientId: string): Promise<TestRecord[]> {
	const local = await offlineDb().tests.where('patientId').equals(patientId).toArray();
	const byId = new Map(local.map((t) => [t.id, t]));
	if (isOnline()) {
		try {
			const res = await fetch(`/api/tests?patientId=${encodeURIComponent(patientId)}`);
			if (res.ok) {
				const remote = (await res.json()) as TestRecord[];
				for (const r of remote) if (!byId.has(r.id)) byId.set(r.id, r);
			}
		} catch {
			/* offline or unreachable; local tests are still returned */
		}
	}
	return [...byId.values()].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}

export async function unsyncedTestCount(): Promise<number> {
	return offlineDb().tests.where('syncStatus').notEqual('synced').count();
}

/** Registering a new patient is blocked once this device is carrying too many unsynced tests. */
export async function canStartNewPatient(): Promise<boolean> {
	return (await unsyncedTestCount()) <= UNSYNCED_TEST_LIMIT;
}

// -- device --

export async function getDeviceId(): Promise<string | undefined> {
	return getKv<string>(DEVICE_ID_KEY);
}

export async function getDevice(): Promise<DeviceRecord | undefined> {
	const id = await getDeviceId();
	return id ? offlineDb().devices.get(id) : undefined;
}

/** Upserts the single device record for this browser; assigns and persists its id on first save. */
export async function saveDevice(d: Omit<DeviceRecord, 'id'> & { id?: string }): Promise<DeviceRecord> {
	let id = d.id ?? (await getDeviceId());
	if (!id) {
		id = ulid();
		await setKv(DEVICE_ID_KEY, id);
	}
	const record: DeviceRecord = { ...d, id };
	await offlineDb().devices.put(record);
	return record;
}

// -- kv --

export async function getKv<T>(key: string): Promise<T | undefined> {
	const row = await offlineDb().kv.get(key);
	return row?.value as T | undefined;
}

export async function setKv<T>(key: string, value: T): Promise<void> {
	await offlineDb().kv.put({ key, value });
}

// -- maintenance --

/** Deletes synced tests (and their telemetry) whose test date is older than `days`, freeing space. */
export async function purgeSyncedOlderThan(days = RETAIN_SYNCED_DAYS): Promise<number> {
	const db = offlineDb();
	const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
	const stale = await db.tests
		.where('syncStatus')
		.equals('synced')
		.and((t) => t.testDate < cutoff)
		.toArray();
	for (const t of stale) {
		await db.transaction('rw', db.tests, db.presentations, db.pointResults, db.spurious, async () => {
			await db.presentations.where('testId').equals(t.id).delete();
			await db.pointResults.where('testId').equals(t.id).delete();
			await db.spurious.where('testId').equals(t.id).delete();
			await db.tests.delete(t.id);
		});
	}
	return stale.length;
}

/** Asks the browser not to silently evict this origin's storage under pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
	if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
	try {
		return await navigator.storage.persist();
	} catch {
		return false;
	}
}
