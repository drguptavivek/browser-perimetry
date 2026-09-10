/**
 * Repository layer contract. Route handlers and services depend on these interfaces only.
 * Implementations live in src/lib/db/repo/*.ts and are the only code that touches Drizzle.
 */
import type {
	DeviceRecord,
	PatientRecord,
	SessionCheckRecord,
	SiteRecord,
	SyncLogRow,
	TestBundle,
	TestRecord,
	UserRecord
} from '../domain';

export interface UserRepo {
	byId(id: string): Promise<UserRecord | null>;
	byUsername(username: string): Promise<UserRecord | null>;
	byOidcSubject(sub: string): Promise<UserRecord | null>;
	list(siteId?: string): Promise<UserRecord[]>;
	create(u: UserRecord): Promise<void>;
	update(id: string, patch: Partial<Pick<UserRecord, 'passwordHash' | 'role' | 'active' | 'siteId' | 'oidcSubject'>>): Promise<void>;
	/** Users deactivated since `sinceIso` (for revocation pull at sync). */
	revokedSince(sinceIso: string | null): Promise<string[]>;
}

export interface SessionRepo {
	create(userId: string, ttlHours: number): Promise<{ id: string; expiresAt: string }>;
	userForSession(sessionId: string): Promise<UserRecord | null>;
	destroy(sessionId: string): Promise<void>;
	purgeExpired(): Promise<number>;
}

export interface SiteRepo {
	list(): Promise<SiteRecord[]>;
	byId(id: string): Promise<SiteRecord | null>;
	byCode(code: string): Promise<SiteRecord | null>;
	create(s: SiteRecord): Promise<void>;
}

export interface DeviceRepo {
	upsert(d: DeviceRecord): Promise<void>;
	byId(id: string): Promise<DeviceRecord | null>;
	list(siteId?: string): Promise<DeviceRecord[]>;
}

export interface PatientRepo {
	byId(id: string): Promise<PatientRecord | null>;
	byUhid(siteId: string, uhid: string): Promise<PatientRecord | null>;
	search(siteId: string, query: string, limit?: number): Promise<PatientRecord[]>;
	/** Idempotent on id; on (site, uhid) collision with a different id, returns conflict and keeps the server row. */
	upsert(p: PatientRecord): Promise<{ conflict: boolean; serverId: string }>;
}

export interface SessionCheckRepo {
	upsert(c: SessionCheckRecord): Promise<void>;
	byId(id: string): Promise<SessionCheckRecord | null>;
	list(filter: { siteId?: string; from?: string; to?: string }): Promise<SessionCheckRecord[]>;
}

export interface TestFilter {
	siteId?: string;
	patientId?: string;
	deviceId?: string;
	from?: string; // test_date inclusive
	to?: string;
	limit?: number;
}

export interface TestRepo {
	/** Idempotent: an existing test id is left untouched and reported as conflict=false, duplicate=true. */
	insertBundle(b: TestBundle): Promise<{ duplicate: boolean }>;
	byId(id: string): Promise<TestRecord | null>;
	bundle(id: string): Promise<TestBundle | null>;
	list(filter: TestFilter): Promise<TestRecord[]>;
	forPatient(patientId: string): Promise<TestRecord[]>;
	setPriority(id: string, priority: boolean): Promise<void>;
	saveReprocessed(r: { id: string; testId: string; configVersion: string; tier: string; reliable: boolean; pointResults: unknown; createdAt: string }): Promise<void>;
}

export interface SyncLogRepo {
	append(rows: SyncLogRow[]): Promise<void>;
	list(filter: { deviceId?: string; limit?: number }): Promise<SyncLogRow[]>;
}

export interface Repos {
	users: UserRepo;
	sessions: SessionRepo;
	sites: SiteRepo;
	devices: DeviceRepo;
	patients: PatientRepo;
	sessionChecks: SessionCheckRepo;
	tests: TestRepo;
	syncLog: SyncLogRepo;
}
