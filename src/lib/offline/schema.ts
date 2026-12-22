/**
 * Dexie (IndexedDB) store. The device keeps only what it produced: patients it registered, tests and
 * telemetry it ran, cached credentials, device config and the sync queue. It never mirrors the server.
 */
import Dexie, { type EntityTable } from 'dexie';
import type { DeviceRecord, PatientRecord, PointResultRow, PresentationRow, SessionCheckRecord, SpuriousResponseRow, TestRecord } from '../domain';

export interface CachedCredential {
	userId: string;
	username: string;
	role: string;
	siteId: string;
	/** argon2id hash of the password, cached after a successful online login. */
	passwordHash: string;
	cachedAt: string;
	revoked: boolean;
}

export interface SyncQueueItem {
	id?: number;
	entity: 'patient' | 'session_check' | 'test' | 'device';
	entityId: string;
	enqueuedAt: string;
	attempts: number;
	lastError: string | null;
	/** Incremented whenever the local entity is changed while a push is in flight. */
	revision: number;
	status: 'pending' | 'retry' | 'conflict';
	nextAttemptAt: string | null;
}

export interface KeyValue {
	key: string;
	value: unknown;
}

export interface SessionEvent {
	id?: number;
	testId: string | null;
	at: string;
	type: string;
	detail: unknown;
}

export class PerimetryDb extends Dexie {
	patients!: EntityTable<PatientRecord, 'id'>;
	tests!: EntityTable<TestRecord, 'id'>;
	presentations!: EntityTable<PresentationRow & { id?: number }, 'id'>;
	pointResults!: EntityTable<PointResultRow & { id?: number }, 'id'>;
	spurious!: EntityTable<SpuriousResponseRow & { id?: number }, 'id'>;
	sessionChecks!: EntityTable<SessionCheckRecord, 'id'>;
	devices!: EntityTable<DeviceRecord, 'id'>;
	credentials!: EntityTable<CachedCredential, 'userId'>;
	syncQueue!: EntityTable<SyncQueueItem, 'id'>;
	kv!: EntityTable<KeyValue, 'key'>;
	events!: EntityTable<SessionEvent, 'id'>;

	constructor(name = 'perimetry') {
		super(name);
		this.version(1).stores({
			patients: 'id, uhid, name, siteId',
			tests: 'id, patientId, eye, testDate, syncStatus, completedAt',
			presentations: '++id, testId, [testId+seq]',
			pointResults: '++id, testId, [testId+pointId]',
			spurious: '++id, testId',
			sessionChecks: 'id, deviceId, timestamp',
			devices: 'id',
			credentials: 'userId, username',
			syncQueue: '++id, entity, entityId, enqueuedAt',
			kv: 'key',
			events: '++id, testId, at'
		});
		this.version(2).stores({
			patients: 'id, uhid, name, siteId',
			tests: 'id, patientId, eye, testDate, syncStatus, completedAt',
			presentations: '++id, testId, [testId+seq]',
			pointResults: '++id, testId, [testId+pointId]',
			spurious: '++id, testId',
			sessionChecks: 'id, deviceId, timestamp',
			devices: 'id',
			credentials: 'userId, username',
			syncQueue: '++id, [entity+entityId], entity, entityId, enqueuedAt, status, nextAttemptAt',
			kv: 'key',
			events: '++id, testId, at'
		}).upgrade(async (tx) => {
			const queue = tx.table('syncQueue');
			await queue.toCollection().modify((item: SyncQueueItem) => {
				item.revision = item.revision ?? 1;
				item.status = item.status ?? 'pending';
				item.nextAttemptAt = item.nextAttemptAt ?? null;
			});
			// Legacy saves appended rows. Keep the newest queued state for each current local entity.
			const latest = new Map<string, SyncQueueItem>();
			for (const row of await queue.toArray() as SyncQueueItem[]) {
				const identity = `${row.entity}:${row.entityId}`;
				const previous = latest.get(identity);
				if (previous?.id !== undefined) await queue.delete(previous.id);
				latest.set(identity, row);
			}
		});
	}
}

let instance: PerimetryDb | null = null;
export function offlineDb(): PerimetryDb {
	if (!instance) instance = new PerimetryDb();
	return instance;
}

export const UNSYNCED_TEST_LIMIT = 20;
export const RETAIN_SYNCED_DAYS = 30;
