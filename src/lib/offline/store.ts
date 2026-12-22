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
import { getCachedUser } from './auth';

const DEVICE_ID_KEY = 'deviceId';

function nowIso(): string {
	return new Date().toISOString();
}

function isPatientRecord(value: unknown): value is PatientRecord {
	if (!value || typeof value !== 'object') return false;
	const patient = value as Partial<PatientRecord>;
	return typeof patient.id === 'string' && typeof patient.siteId === 'string' && typeof patient.uhid === 'string' && typeof patient.name === 'string';
}

export function isOnline(): boolean {
	return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Enqueues an entity inside the caller's transaction and advances its revision on repeated saves. */
async function enqueue(entity: SyncQueueItem['entity'], entityId: string, db = offlineDb()): Promise<void> {
	const existing = await db.syncQueue.where('[entity+entityId]').equals([entity, entityId]).first();
	if (existing?.id !== undefined) {
		await db.syncQueue.update(existing.id, {
			revision: (existing.revision ?? 1) + 1,
			status: 'pending',
			lastError: null,
			nextAttemptAt: null
		});
		return;
	}
	await db.syncQueue.add({
		entity,
		entityId,
		enqueuedAt: nowIso(),
		attempts: 0,
		lastError: null,
		revision: 1,
		status: 'pending',
		nextAttemptAt: null
	});
}

// -- patients --

export async function savePatient(p: PatientRecord): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.patients, db.syncQueue, async () => {
		await db.patients.put(p);
		await enqueue('patient', p.id, db);
	});
}

export async function getPatient(id: string): Promise<PatientRecord | undefined> {
	const user = await getCachedUser();
	if (!user) return undefined;
	const local = await offlineDb().patients.get(id);
	if (local && local.siteId === user.siteId) return local;
	if (!isOnline()) return undefined;
	try {
		const response = await fetch(`/api/patients?id=${encodeURIComponent(id)}`);
		if (!response.ok) throw new Error(`patient lookup failed (${response.status})`);
		const body = await response.json();
		if (!Array.isArray(body) || !body.every(isPatientRecord)) throw new Error('patient lookup response is malformed');
		const rows = body as PatientRecord[];
		const remote = rows.find((row) => row.id === id && row.siteId === user.siteId);
		if (!remote) return undefined;
		const db = offlineDb();
		return db.transaction('rw', db.patients, async () => {
			const current = await db.patients.get(id);
			if (current) return current.siteId === user.siteId ? current : undefined;
			await db.patients.put(remote);
			return remote;
		});
	} catch (error) {
		if (error instanceof TypeError) return undefined;
		throw error;
	}
}

export async function searchPatients(q: string): Promise<PatientRecord[]> {
	const needle = q.trim().toLowerCase();
	if (!needle) return [];
	const user = await getCachedUser();
	if (!user) return [];
	const all = await offlineDb().patients.toArray();
	const local = all.filter((p) => !!user && p.siteId === user.siteId && (p.uhid.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle)));
	if (!isOnline()) return local;
	try {
		const response = await fetch(`/api/patients?q=${encodeURIComponent(q)}`);
		if (!response.ok) throw new Error(`patient search failed (${response.status})`);
		const body = await response.json();
		if (!Array.isArray(body) || !body.every(isPatientRecord)) throw new Error('patient search response is malformed');
		const remote = body as PatientRecord[];
		const merged = new Map<string, PatientRecord>();
		for (const patient of remote) if (user && patient.siteId === user.siteId) merged.set(patient.id, patient);
		// Local rows win because they may contain a newly registered or edited unsynced record.
		for (const patient of local) {
			const canonical = await getKv<string>(`patientAlias:${patient.id}`);
			merged.set(canonical ?? patient.id, patient);
		}
		return [...merged.values()];
	} catch (error) {
		// Only a transport failure permits the offline fallback. HTTP auth and server errors remain visible.
		if (error instanceof TypeError) return local;
		throw error;
	}
}

/** Online lookup by UHID first (site-scoped, authoritative), falling back to this device's cache. */
export async function findPatientByUhid(uhid: string): Promise<PatientRecord | undefined> {
	if (isOnline()) {
		try {
			const res = await fetch(`/api/patients?uhid=${encodeURIComponent(uhid)}`);
			if (res.ok) {
				const body = await res.json();
				if (!Array.isArray(body) || !body.every(isPatientRecord)) throw new Error('patient lookup response is malformed');
				const rows = body as PatientRecord[];
				if (rows.length > 0) return rows[0];
			} else {
				throw new Error(`patient lookup failed (${res.status})`);
			}
		} catch (error) {
			if (!(error instanceof TypeError)) throw error;
			/* network failure; fall through to the local cache */
		}
	}
	const user = await getCachedUser();
	if (!user) return undefined;
	return offlineDb().patients.where('uhid').equals(uhid).and((patient) => patient.siteId === user.siteId).first();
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
	const db = offlineDb();
	await db.transaction('rw', db.sessionChecks, db.syncQueue, async () => {
		await db.sessionChecks.put(c);
		await enqueue('session_check', c.id, db);
	});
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
		await enqueue('test', b.test.id, db);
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

function isTestRecord(value: unknown): value is TestRecord {
	if (!value || typeof value !== 'object') return false;
	const test = value as Partial<TestRecord>;
	return typeof test.id === 'string' && typeof test.patientId === 'string' && typeof test.technicianId === 'string' && typeof test.deviceId === 'string';
}

function isTestBundle(value: unknown): value is TestBundle {
	return !!value && typeof value === 'object' && isTestRecord((value as { test?: unknown }).test);
}

/** Local bundle first (this device may have run the test itself); falls back to the server. */
export async function getTestBundle(id: string): Promise<TestBundle | undefined> {
	const user = await getCachedUser();
	if (!user) return undefined;
	const db = offlineDb();
	const test = await db.tests.get(id);
	if (test) {
		const patient = await db.patients.get(test.patientId);
		if (!patient || patient.siteId !== user.siteId) return undefined;
		return readLocalBundle(id, test);
	}
	if (isOnline()) {
		try {
			const res = await fetch(`/api/tests/${encodeURIComponent(id)}`);
			if (!res.ok) {
				if (res.status === 404) return undefined;
				throw new Error(`test lookup failed (${res.status})`);
			}
			const remote = await res.json();
			if (!isTestBundle(remote)) throw new Error('test lookup response is malformed');
			const patient = await getPatient(remote.test.patientId);
			if (!patient || patient.siteId !== user.siteId) return undefined;
			return remote;
		} catch (error) {
			if (error instanceof TypeError) return undefined;
			throw error;
		}
	}
	return undefined;
}

/** Merges this device's local tests with the site's online record, deduped by id (local copy wins). */
export async function listTestsForPatient(patientId: string): Promise<TestRecord[]> {
	const user = await getCachedUser();
	if (!user) return [];
	const canonical = await getKv<string>(`patientAlias:${patientId}`) ?? patientId;
	const aliases = await offlineDb().kv.filter((row) => row.key.startsWith('patientAlias:') && row.value === canonical).toArray();
	const ids = [...new Set([patientId, canonical, ...aliases.map((row) => row.key.slice('patientAlias:'.length))])];
	const db = offlineDb();
	const patients = await db.patients.bulkGet(ids);
	const localPatientIds = new Set(patients.filter((patient): patient is PatientRecord => !!patient && patient.siteId === user.siteId).map((patient) => patient.id));
	const local = (await db.tests.where('patientId').anyOf(ids).toArray()).filter((test) => localPatientIds.has(test.patientId));
	const byId = new Map(local.map((t) => [t.id, t]));
	if (isOnline()) {
		// The endpoint enforces site access even when this device has not cached the patient yet.
		try {
			const res = await fetch(`/api/tests?patientId=${encodeURIComponent(canonical)}`);
			if (res.status === 404) return [...byId.values()].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
			if (!res.ok) throw new Error(`test list failed (${res.status})`);
			const body = await res.json();
			if (!Array.isArray(body) || !body.every(isTestRecord)) throw new Error('test list response is malformed');
			for (const r of body as TestRecord[]) if (ids.includes(r.patientId) && !byId.has(r.id)) byId.set(r.id, r);
		} catch (error) {
			if (!(error instanceof TypeError)) throw error;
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
