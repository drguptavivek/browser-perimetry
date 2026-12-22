/** PostgreSQL repository implementations. Every operation awaits migration readiness. */
import { and, asc, desc, eq, gte, ilike, inArray, lt, lte, ne, or } from 'drizzle-orm';
import { ulid } from 'ulid';
import type {
	DeviceRecord,
	PatientRecord,
	PointResultRow,
	PresentationRow,
	SessionCheckRecord,
	SiteRecord,
	SpuriousResponseRow,
	SyncLogRow,
	TestBundle,
	TestRecord,
	UserRecord
} from '../../domain';
import { RepositoryConflictError } from '../errors';
import type { PgContext, PgDb } from '../client.pg';
import { schema } from '../client.pg';
import type { AppRepos } from '../index';
import type { SiteConfigRecord, SiteConfigRepo, SiteConfigStatus } from './siteConfig';
import type { PatientExportRepo } from './patient';
import type { TestExportRepo } from './test';
import type { TestFilter } from '../repositories';
import { chunk, clampLimit, dateRangeToTimestampBounds, likePattern } from './util';

type UserRow = typeof schema.user.$inferSelect;
type TestRow = typeof schema.test.$inferSelect;
type PresentationDbRow = typeof schema.presentation.$inferSelect;
type PointResultDbRow = typeof schema.pointResult.$inferSelect;
type SpuriousDbRow = typeof schema.spuriousResponse.$inferSelect;
type SiteConfigRow = typeof schema.siteConfig.$inferSelect;

async function database(context: PgContext): Promise<PgDb> {
	const ready = await context.ready;
	if (context.migrationError) throw context.migrationError;
	return ready.db;
}

async function first<T>(query: Promise<T[]>): Promise<T | null> {
	const rows = await query;
	return rows[0] ?? null;
}

function userRecord(r: UserRow): UserRecord {
	return { ...r, role: r.role as UserRecord['role'] };
}

function patientRecord(r: typeof schema.patient.$inferSelect): PatientRecord {
	return { ...r, sex: r.sex as PatientRecord['sex'] };
}

function testRecord(r: TestRow): TestRecord {
	return {
		...r,
		displayGeometry: r.displayGeometry ? JSON.parse(r.displayGeometry) : null,
		omittedPoints: JSON.parse(r.omittedPoints) as string[],
		blindSpotXy: JSON.parse(r.blindSpotXy) as { x: number; y: number }
	} as TestRecord;
}

function testRow(t: TestRecord): TestRow {
	return {
		...t,
		displayGeometry: t.displayGeometry ? JSON.stringify(t.displayGeometry) : null,
		repeatOfTestId: t.repeatOfTestId ?? null,
		omittedPoints: JSON.stringify(t.omittedPoints),
		blindSpotXy: JSON.stringify(t.blindSpotXy)
	} as TestRow;
}

function presentationRecord(r: PresentationDbRow): PresentationRow {
	return { ...r, rgbRendered: r.rgbRendered ? (JSON.parse(r.rgbRendered) as [number, number, number]) : null } as PresentationRow;
}

function presentationRow(testId: string, p: PresentationRow): PresentationDbRow {
	return { ...p, testId, rgbRendered: p.rgbRendered ? JSON.stringify(p.rgbRendered) : null } as PresentationDbRow;
}

function siteConfigRecord(r: SiteConfigRow): SiteConfigRecord {
	return { ...r, payload: JSON.parse(r.payload), status: r.status as SiteConfigStatus };
}

function testConditions(filter: TestFilter) {
	const conditions = [];
	if (filter.patientId) conditions.push(eq(schema.test.patientId, filter.patientId));
	if (filter.deviceId) conditions.push(eq(schema.test.deviceId, filter.deviceId));
	if (filter.from) conditions.push(gte(schema.test.testDate, filter.from));
	if (filter.to) conditions.push(lte(schema.test.testDate, filter.to));
	return conditions;
}

function presentationChunks<T>(rows: readonly T[]): T[][] {
	// 500 rows keeps the 20k legal bundle well below PostgreSQL/SQLite parameter limits.
	return chunk(rows, 500);
}

export function createPostgresRepos(context: PgContext): AppRepos {
	const users = {
		async byId(id: string): Promise<UserRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.user).where(eq(schema.user.id, id)).limit(1));
			return row ? userRecord(row) : null;
		},
		async byUsername(username: string): Promise<UserRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.user).where(eq(schema.user.username, username)).limit(1));
			return row ? userRecord(row) : null;
		},
		async byOidcSubject(sub: string): Promise<UserRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.user).where(eq(schema.user.oidcSubject, sub)).limit(1));
			return row ? userRecord(row) : null;
		},
		async list(siteId?: string): Promise<UserRecord[]> {
			const db = await database(context);
			const rows = siteId
				? await db.select().from(schema.user).where(eq(schema.user.siteId, siteId))
				: await db.select().from(schema.user);
			return rows.map(userRecord);
		},
		async create(u: UserRecord): Promise<void> {
			const db = await database(context);
			await db.insert(schema.user).values(u);
		},
		async update(id: string, patch: Partial<Pick<UserRecord, 'passwordHash' | 'role' | 'active' | 'siteId' | 'oidcSubject'>>): Promise<void> {
			if (Object.keys(patch).length === 0) return;
			const db = await database(context);
			await db.update(schema.user).set(patch).where(eq(schema.user.id, id));
		},
		async revokedSince(_sinceIso: string | null): Promise<string[]> {
			const db = await database(context);
			const rows = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.active, false));
			return rows.map((r) => r.id);
		}
	};

	const sessions = {
		async create(userId: string, ttlHours: number): Promise<{ id: string; expiresAt: string }> {
			const id = ulid();
			const createdAt = new Date();
			const expiresAt = new Date(createdAt.getTime() + ttlHours * 60 * 60 * 1000).toISOString();
			const db = await database(context);
			await db.insert(schema.authSession).values({ id, userId, createdAt: createdAt.toISOString(), expiresAt });
			return { id, expiresAt };
		},
		async userForSession(sessionId: string): Promise<UserRecord | null> {
			const db = await database(context);
			const row = await first(
				db
					.select({ user: schema.user, expiresAt: schema.authSession.expiresAt })
					.from(schema.authSession)
					.innerJoin(schema.user, eq(schema.authSession.userId, schema.user.id))
					.where(eq(schema.authSession.id, sessionId))
					.limit(1)
			);
			if (!row || row.expiresAt <= new Date().toISOString()) return null;
			return userRecord(row.user);
		},
		async destroy(sessionId: string): Promise<void> {
			const db = await database(context);
			await db.delete(schema.authSession).where(eq(schema.authSession.id, sessionId));
		},
		async purgeExpired(): Promise<number> {
			const db = await database(context);
			const result = await db.delete(schema.authSession).where(lt(schema.authSession.expiresAt, new Date().toISOString()));
			return result.rowCount ?? 0;
		}
	};

	const sites = {
		async list(): Promise<SiteRecord[]> {
			const db = await database(context);
			return db.select().from(schema.site);
		},
		async byId(id: string): Promise<SiteRecord | null> {
			const db = await database(context);
			return first(db.select().from(schema.site).where(eq(schema.site.id, id)).limit(1));
		},
		async byCode(code: string): Promise<SiteRecord | null> {
			const db = await database(context);
			return first(db.select().from(schema.site).where(eq(schema.site.code, code)).limit(1));
		},
		async create(s: SiteRecord): Promise<void> {
			const db = await database(context);
			await db.insert(schema.site).values(s);
		}
	};

	const devices = {
		async upsert(d: DeviceRecord): Promise<void> {
			const db = await database(context);
			await db.transaction(async (tx) => {
				const existing = await first(tx.select({ id: schema.device.id }).from(schema.device).where(eq(schema.device.id, d.id)).limit(1));
				if (existing) {
					await tx.update(schema.device).set({ ...d, id: undefined, createdAt: undefined }).where(eq(schema.device.id, d.id));
				} else await tx.insert(schema.device).values(d);
			});
		},
		async byId(id: string): Promise<DeviceRecord | null> {
			const db = await database(context);
			return first(db.select().from(schema.device).where(eq(schema.device.id, id)).limit(1));
		},
		async list(siteId?: string): Promise<DeviceRecord[]> {
			const db = await database(context);
			return siteId
				? db.select().from(schema.device).where(eq(schema.device.siteId, siteId)).orderBy(asc(schema.device.createdAt), asc(schema.device.id))
				: db.select().from(schema.device).orderBy(asc(schema.device.createdAt), asc(schema.device.id));
		}
	};

	const patients: PatientExportRepo = {
		async byId(id: string): Promise<PatientRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.patient).where(eq(schema.patient.id, id)).limit(1));
			return row ? patientRecord(row) : null;
		},
		async byIds(ids: readonly string[]): Promise<PatientRecord[]> {
			if (!ids.length) return [];
			const db = await database(context);
			const out: PatientRecord[] = [];
			for (const idsChunk of chunk(ids)) {
				const rows = await db.select().from(schema.patient).where(inArray(schema.patient.id, idsChunk));
				out.push(...rows.map(patientRecord));
			}
			return out;
		},
		async byUhid(siteId: string, uhid: string): Promise<PatientRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.patient).where(and(eq(schema.patient.siteId, siteId), eq(schema.patient.uhid, uhid))).limit(1));
			return row ? patientRecord(row) : null;
		},
		async search(siteId: string, query: string, limit?: number): Promise<PatientRecord[]> {
			const db = await database(context);
			const rows = await db
				.select()
				.from(schema.patient)
				.where(and(eq(schema.patient.siteId, siteId), or(ilike(schema.patient.uhid, likePattern(query)), ilike(schema.patient.name, likePattern(query)))))
				.limit(clampLimit(limit, 20, 50));
			return rows.map(patientRecord);
		},
		async upsert(p: PatientRecord): Promise<{ conflict: boolean; serverId: string }> {
			const db = await database(context);
			return db.transaction(async (tx) => {
				const byId = await first(tx.select().from(schema.patient).where(eq(schema.patient.id, p.id)).limit(1));
				if (byId) {
					if (byId.siteId !== p.siteId || byId.uhid !== p.uhid) throw new RepositoryConflictError('Patient id is already assigned to another site or UHID');
					await tx.update(schema.patient).set({ name: p.name, age: p.age, sex: p.sex, updatedAt: p.updatedAt }).where(eq(schema.patient.id, p.id));
					return { conflict: false, serverId: p.id };
				}
				const bySiteUhid = await first(tx.select({ id: schema.patient.id }).from(schema.patient).where(and(eq(schema.patient.siteId, p.siteId), eq(schema.patient.uhid, p.uhid))).limit(1));
				if (bySiteUhid) return { conflict: true, serverId: bySiteUhid.id };
				await tx.insert(schema.patient).values(p);
				return { conflict: false, serverId: p.id };
			});
		}
	};

	const sessionChecks = {
		async upsert(c: SessionCheckRecord): Promise<void> {
			const db = await database(context);
			await db.transaction(async (tx) => {
				const existing = await first(tx.select({ id: schema.sessionCheck.id }).from(schema.sessionCheck).where(eq(schema.sessionCheck.id, c.id)).limit(1));
				if (existing) {
					await tx.update(schema.sessionCheck).set({ ...c, id: undefined }).where(eq(schema.sessionCheck.id, c.id));
				} else await tx.insert(schema.sessionCheck).values(c);
			});
		},
		async byId(id: string): Promise<SessionCheckRecord | null> {
			const db = await database(context);
			return first(db.select().from(schema.sessionCheck).where(eq(schema.sessionCheck.id, id)).limit(1));
		},
		async list(filter: { siteId?: string; from?: string; to?: string }): Promise<SessionCheckRecord[]> {
			const db = await database(context);
			const { gte: from, lt: to } = dateRangeToTimestampBounds(filter.from, filter.to);
			const conditions = [];
			if (from) conditions.push(gte(schema.sessionCheck.timestamp, from));
			if (to) conditions.push(lt(schema.sessionCheck.timestamp, to));
			if (filter.siteId) {
				conditions.push(eq(schema.device.siteId, filter.siteId));
				const rows = await db.select({ sc: schema.sessionCheck }).from(schema.sessionCheck).innerJoin(schema.device, eq(schema.sessionCheck.deviceId, schema.device.id)).where(and(...conditions)).orderBy(asc(schema.sessionCheck.timestamp), asc(schema.sessionCheck.id));
				return rows.map((r) => r.sc);
			}
			const rows = conditions.length
				? await db.select().from(schema.sessionCheck).where(and(...conditions)).orderBy(asc(schema.sessionCheck.timestamp), asc(schema.sessionCheck.id))
				: await db.select().from(schema.sessionCheck).orderBy(asc(schema.sessionCheck.timestamp), asc(schema.sessionCheck.id));
			return rows;
		}
	};

	const tests: TestExportRepo = {
		async insertBundle(b: TestBundle): Promise<{ duplicate: boolean }> {
			const db = await database(context);
			return db.transaction(async (tx) => {
				const existing = await first(tx.select({ id: schema.test.id }).from(schema.test).where(eq(schema.test.id, b.test.id)).limit(1));
				if (existing) return { duplicate: true };
				if (b.test.repeatOfTestId) {
					const original = await first(tx.select().from(schema.test).where(eq(schema.test.id, b.test.repeatOfTestId)).limit(1));
					if (!original || original.repeatOfTestId || original.patientId !== b.test.patientId || original.eye !== b.test.eye || original.testDate !== b.test.testDate || !b.test.abortReason) {
						throw new RepositoryConflictError('Gross recovery must reference an original same-eye, same-date test');
					}
				}
				await tx.insert(schema.test).values(testRow(b.test));
				for (const rows of presentationChunks(b.presentations)) await tx.insert(schema.presentation).values(rows.map((p) => presentationRow(b.test.id, p)));
				for (const rows of presentationChunks(b.pointResults)) await tx.insert(schema.pointResult).values(rows.map((p) => ({ ...p, testId: b.test.id })));
				for (const rows of presentationChunks(b.spurious)) await tx.insert(schema.spuriousResponse).values(rows.map((s) => ({ id: ulid(), testId: b.test.id, timestampMs: s.timestampMs, responseSource: s.responseSource })));
				return { duplicate: false };
			});
		},
		async byId(id: string): Promise<TestRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.test).where(eq(schema.test.id, id)).limit(1));
			return row ? testRecord(row) : null;
		},
		async byIds(ids: readonly string[]): Promise<TestRecord[]> {
			if (!ids.length) return [];
			const db = await database(context);
			const out: TestRecord[] = [];
			for (const idsChunk of chunk(ids)) out.push(...(await db.select().from(schema.test).where(inArray(schema.test.id, idsChunk))).map(testRecord));
			return out;
		},
		async bundle(id: string): Promise<TestBundle | null> {
			const db = await database(context);
			const test = await first(db.select().from(schema.test).where(eq(schema.test.id, id)).limit(1));
			if (!test) return null;
			const presentations = await db.select().from(schema.presentation).where(eq(schema.presentation.testId, id)).orderBy(asc(schema.presentation.seq));
			const pointResults = await db.select().from(schema.pointResult).where(eq(schema.pointResult.testId, id));
			const spurious = await db.select().from(schema.spuriousResponse).where(eq(schema.spuriousResponse.testId, id));
			return { test: testRecord(test), presentations: presentations.map(presentationRecord), pointResults: pointResults as PointResultRow[], spurious: spurious as SpuriousResponseRow[] };
		},
		async list(filter: TestFilter): Promise<TestRecord[]> {
			const db = await database(context);
			const conditions = testConditions(filter);
			const n = clampLimit(filter.limit, 100, 1000);
			if (filter.siteId) {
				const rows = await db.select({ t: schema.test }).from(schema.test).innerJoin(schema.patient, eq(schema.test.patientId, schema.patient.id)).where(and(eq(schema.patient.siteId, filter.siteId), ...conditions)).limit(n);
				return rows.map((r) => testRecord(r.t));
			}
			const rows = conditions.length ? await db.select().from(schema.test).where(and(...conditions)).limit(n) : await db.select().from(schema.test).limit(n);
			return rows.map(testRecord);
		},
		async exportList(filter: TestFilter): Promise<TestRecord[]> {
			const db = await database(context);
			const conditions = testConditions(filter);
			if (filter.siteId) {
				const rows = await db.select({ t: schema.test }).from(schema.test).innerJoin(schema.patient, eq(schema.test.patientId, schema.patient.id)).where(and(eq(schema.patient.siteId, filter.siteId), ...conditions)).orderBy(asc(schema.test.testDate), asc(schema.test.id));
				return rows.map((r) => testRecord(r.t));
			}
			const rows = conditions.length
				? await db.select().from(schema.test).where(and(...conditions)).orderBy(asc(schema.test.testDate), asc(schema.test.id))
				: await db.select().from(schema.test).orderBy(asc(schema.test.testDate), asc(schema.test.id));
			return rows.map(testRecord);
		},
		async forPatient(patientId: string): Promise<TestRecord[]> {
			const db = await database(context);
			return (await db.select().from(schema.test).where(eq(schema.test.patientId, patientId))).map(testRecord);
		},
		async setPriority(id: string, priority: boolean): Promise<void> {
			const db = await database(context);
			await db.update(schema.test).set({ priority }).where(eq(schema.test.id, id));
		},
		async saveReprocessed(r): Promise<void> {
			const db = await database(context);
			await db.insert(schema.reprocessedResult).values({ ...r, pointResults: JSON.stringify(r.pointResults) });
		},
		async presentationsForTestIds(ids: readonly string[]): Promise<PresentationRow[]> {
			if (!ids.length) return [];
			const db = await database(context);
			const out: PresentationRow[] = [];
			for (const idsChunk of chunk(ids)) out.push(...(await db.select().from(schema.presentation).where(inArray(schema.presentation.testId, idsChunk)).orderBy(asc(schema.presentation.testId), asc(schema.presentation.seq))).map(presentationRecord));
			const rank = new Map(ids.map((id, index) => [id, index]));
			out.sort((a, b) => (rank.get(a.testId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.testId) ?? Number.MAX_SAFE_INTEGER) || a.seq - b.seq);
			return out;
		},
		async pointResultsForTestIds(ids: readonly string[]): Promise<PointResultRow[]> {
			if (!ids.length) return [];
			const db = await database(context);
			const out: PointResultRow[] = [];
			for (const idsChunk of chunk(ids)) out.push(...(await db.select().from(schema.pointResult).where(inArray(schema.pointResult.testId, idsChunk)).orderBy(asc(schema.pointResult.testId), asc(schema.pointResult.pointId))) as PointResultRow[]);
			const rank = new Map(ids.map((id, index) => [id, index]));
			out.sort((a, b) => (rank.get(a.testId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.testId) ?? Number.MAX_SAFE_INTEGER) || a.pointId.localeCompare(b.pointId));
			return out;
		}
	};

	const syncLog = {
		async append(rows: SyncLogRow[]): Promise<void> {
			if (!rows.length) return;
			const db = await database(context);
			for (const rowsChunk of chunk(rows)) await db.insert(schema.syncLog).values(rowsChunk);
		},
		async list(filter: { deviceId?: string; limit?: number }): Promise<SyncLogRow[]> {
			const db = await database(context);
			const q = filter.deviceId ? db.select().from(schema.syncLog).where(eq(schema.syncLog.deviceId, filter.deviceId)) : db.select().from(schema.syncLog);
			return (await q.orderBy(desc(schema.syncLog.pushedAt)).limit(clampLimit(filter.limit, 100, 500))) as SyncLogRow[];
		}
	};

	const siteConfigs: SiteConfigRepo = {
		async list(siteId?: string): Promise<SiteConfigRecord[]> {
			const db = await database(context);
			const rows = siteId ? await db.select().from(schema.siteConfig).where(eq(schema.siteConfig.siteId, siteId)).orderBy(desc(schema.siteConfig.createdAt)) : await db.select().from(schema.siteConfig).orderBy(desc(schema.siteConfig.createdAt));
			return rows.map(siteConfigRecord);
		},
		async byId(id: string): Promise<SiteConfigRecord | null> {
			const db = await database(context);
			const row = await first(db.select().from(schema.siteConfig).where(eq(schema.siteConfig.id, id)).limit(1));
			return row ? siteConfigRecord(row) : null;
		},
		async propose(rec): Promise<void> {
			const db = await database(context);
			await db.insert(schema.siteConfig).values({ ...rec, payload: JSON.stringify(rec.payload), status: 'proposed', approvedBy: null, approvedAt: null });
		},
		async approve(id: string, approvedBy: string, approvedAt: string): Promise<SiteConfigRecord | null> {
			const db = await database(context);
			return db.transaction(async (tx) => {
				const target = await first(tx.select().from(schema.siteConfig).where(eq(schema.siteConfig.id, id)).limit(1));
				if (!target) return null;
				await tx.update(schema.siteConfig).set({ status: 'retired' }).where(and(eq(schema.siteConfig.siteId, target.siteId), eq(schema.siteConfig.kind, target.kind), eq(schema.siteConfig.status, 'approved'), ne(schema.siteConfig.id, id)));
				await tx.update(schema.siteConfig).set({ status: 'approved', approvedBy, approvedAt }).where(eq(schema.siteConfig.id, id));
				return siteConfigRecord({ ...target, status: 'approved', approvedBy, approvedAt });
			});
		}
	};

	return { users, sessions, sites, devices, patients, sessionChecks, tests, syncLog, siteConfigs };
}
