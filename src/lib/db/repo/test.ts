/**
 * Drizzle implementation of TestRepo, plus a couple of batch-read helpers (not part of the
 * TestRepo interface in repositories.ts) that the CSV/Parquet exporters and the dashboard need to
 * fetch presentation/point-result rows for many tests without doing it one test at a time. Those
 * extra methods are exposed through `AppRepos` in src/lib/db/index.ts.
 */
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { ulid } from 'ulid';
import type { PointResultRow, PresentationRow, SpuriousResponseRow, TestBundle, TestRecord } from '../../domain';
import type { TestFilter, TestRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';
import { RepositoryConflictError } from '../errors';
import { chunk, clampLimit } from './util';

type TestRow = typeof schema.test.$inferSelect;
type PresentationDbRow = typeof schema.presentation.$inferSelect;
type PointResultDbRow = typeof schema.pointResult.$inferSelect;
type SpuriousDbRow = typeof schema.spuriousResponse.$inferSelect;

// Several columns (eye, fixationTarget, gridVariant, anchorStatus, blindSpotStatus, abortReason,
// fullscreenStatus, tier, syncStatus, kind, classification, confidence, responseSource,
// classificationPass) are untyped text in the schema, so Drizzle infers `string`; these mapper
// functions are the one place that narrows them back to their domain literal-union types. The
// values themselves were only ever written by `insertBundle`, whose input is validated against
// `isTestBundle` at the API boundary, so this is a type-level assertion, not a re-validation.
function testRowToRecord(r: TestRow): TestRecord {
	return {
		...r,
		displayGeometry: r.displayGeometry ? JSON.parse(r.displayGeometry) : null,
		omittedPoints: JSON.parse(r.omittedPoints) as string[],
		blindSpotXy: JSON.parse(r.blindSpotXy) as { x: number; y: number }
	} as TestRecord;
}

function testRecordToRow(t: TestRecord): TestRow {
	return { ...t, displayGeometry: t.displayGeometry ? JSON.stringify(t.displayGeometry) : null, repeatOfTestId: t.repeatOfTestId ?? null, omittedPoints: JSON.stringify(t.omittedPoints), blindSpotXy: JSON.stringify(t.blindSpotXy) };
}

function presentationRowToDomain(r: PresentationDbRow): PresentationRow {
	return { ...r, rgbRendered: r.rgbRendered ? (JSON.parse(r.rgbRendered) as [number, number, number]) : null } as PresentationRow;
}

function presentationDomainToRow(testId: string, p: PresentationRow): PresentationDbRow {
	return { ...p, testId, rgbRendered: p.rgbRendered ? JSON.stringify(p.rgbRendered) : null };
}

function pointResultRowToDomain(r: PointResultDbRow): PointResultRow {
	return r as PointResultRow;
}

export interface TestExportRepo extends TestRepo {
	/** Batch lookup by id, e.g. to resolve site-scoping for a bulk operation without one query per id. */
	byIds(ids: readonly string[]): Promise<TestRecord[]>;
	presentationsForTestIds(ids: readonly string[]): Promise<PresentationRow[]>;
	pointResultsForTestIds(ids: readonly string[]): Promise<PointResultRow[]>;
	exportList(filter: TestFilter): Promise<TestRecord[]>;
}

export function createTestRepo(db: Db): TestExportRepo {
	function bundleFromRows(
		test: TestRow,
		presentations: PresentationDbRow[],
		pointResults: PointResultDbRow[],
		spurious: SpuriousDbRow[]
	): TestBundle {
		return {
			test: testRowToRecord(test),
			presentations: presentations.map(presentationRowToDomain),
			pointResults: pointResults.map(pointResultRowToDomain),
			spurious: spurious.map((s): SpuriousResponseRow => ({ testId: s.testId, timestampMs: s.timestampMs, responseSource: s.responseSource as SpuriousResponseRow['responseSource'] }))
		};
	}

	return {
		async insertBundle(b: TestBundle): Promise<{ duplicate: boolean }> {
			return db.transaction((tx) => {
				const existing = tx.select({ id: schema.test.id }).from(schema.test).where(eq(schema.test.id, b.test.id)).get();
				if (existing) return { duplicate: true };
				if (b.test.repeatOfTestId) {
					const original = tx.select().from(schema.test).where(eq(schema.test.id, b.test.repeatOfTestId)).get();
					if (!original || original.repeatOfTestId || original.patientId !== b.test.patientId || original.eye !== b.test.eye || original.testDate !== b.test.testDate || !b.test.abortReason) {
						throw new RepositoryConflictError('Gross recovery must reference an original same-eye, same-date test');
					}
				}

				tx.insert(schema.test).values(testRecordToRow(b.test)).run();
				if (b.presentations.length) {
					for (const rows of chunk(b.presentations, 100)) {
						tx.insert(schema.presentation)
							.values(rows.map((p) => presentationDomainToRow(b.test.id, p)))
							.run();
					}
				}
				if (b.pointResults.length) {
					for (const rows of chunk(b.pointResults, 100)) {
						tx.insert(schema.pointResult)
							.values(rows.map((p) => ({ ...p, testId: b.test.id })))
							.run();
					}
				}
				if (b.spurious.length) {
					for (const rows of chunk(b.spurious, 100)) {
						tx.insert(schema.spuriousResponse)
							.values(rows.map((s) => ({ id: ulid(), testId: b.test.id, timestampMs: s.timestampMs, responseSource: s.responseSource })))
							.run();
					}
				}
				return { duplicate: false };
			});
		},

		async byId(id: string): Promise<TestRecord | null> {
			const row = db.select().from(schema.test).where(eq(schema.test.id, id)).get();
			return row ? testRowToRecord(row) : null;
		},

		async byIds(ids: readonly string[]): Promise<TestRecord[]> {
			if (ids.length === 0) return [];
			const out: TestRecord[] = [];
			for (const batch of chunk(ids)) {
				out.push(...db.select().from(schema.test).where(inArray(schema.test.id, batch)).all().map(testRowToRecord));
			}
			return out;
		},

		async bundle(id: string): Promise<TestBundle | null> {
			const test = db.select().from(schema.test).where(eq(schema.test.id, id)).get();
			if (!test) return null;
			const presentations = db.select().from(schema.presentation).where(eq(schema.presentation.testId, id)).orderBy(schema.presentation.seq).all();
			const pointResults = db.select().from(schema.pointResult).where(eq(schema.pointResult.testId, id)).all();
			const spurious = db.select().from(schema.spuriousResponse).where(eq(schema.spuriousResponse.testId, id)).all();
			return bundleFromRows(test, presentations, pointResults, spurious);
		},

		async list(filter: TestFilter): Promise<TestRecord[]> {
			const n = clampLimit(filter.limit, 100, 1000);
			const conditions = [];
			if (filter.patientId) conditions.push(eq(schema.test.patientId, filter.patientId));
			if (filter.deviceId) conditions.push(eq(schema.test.deviceId, filter.deviceId));
			if (filter.from) conditions.push(gte(schema.test.testDate, filter.from));
			if (filter.to) conditions.push(lte(schema.test.testDate, filter.to));

			if (!filter.siteId) {
				const q = db.select().from(schema.test);
				const rows = (conditions.length ? q.where(and(...conditions)) : q).limit(n).all();
				return rows.map(testRowToRecord);
			}
			const rows = db
				.select({ t: schema.test })
				.from(schema.test)
				.innerJoin(schema.patient, eq(schema.test.patientId, schema.patient.id))
				.where(and(eq(schema.patient.siteId, filter.siteId), ...conditions))
				.limit(n)
				.all();
			return rows.map((r) => testRowToRecord(r.t));
		},

		async exportList(filter: TestFilter): Promise<TestRecord[]> {
			const conditions = [];
			if (filter.patientId) conditions.push(eq(schema.test.patientId, filter.patientId));
			if (filter.deviceId) conditions.push(eq(schema.test.deviceId, filter.deviceId));
			if (filter.from) conditions.push(gte(schema.test.testDate, filter.from));
			if (filter.to) conditions.push(lte(schema.test.testDate, filter.to));
			if (!filter.siteId) {
				const q = db.select().from(schema.test).orderBy(schema.test.testDate, schema.test.id);
				const rows = conditions.length ? q.where(and(...conditions)).all() : q.all();
				return rows.map(testRowToRecord);
			}
			const rows = db
				.select({ t: schema.test })
				.from(schema.test)
				.innerJoin(schema.patient, eq(schema.test.patientId, schema.patient.id))
				.where(and(eq(schema.patient.siteId, filter.siteId), ...conditions))
				.orderBy(schema.test.testDate, schema.test.id)
				.all();
			return rows.map((r) => testRowToRecord(r.t));
		},

		async forPatient(patientId: string): Promise<TestRecord[]> {
			const rows = db.select().from(schema.test).where(eq(schema.test.patientId, patientId)).all();
			return rows.map(testRowToRecord);
		},

		async setPriority(id: string, priority: boolean): Promise<void> {
			db.update(schema.test).set({ priority }).where(eq(schema.test.id, id)).run();
		},

		async saveReprocessed(r: {
			id: string;
			testId: string;
			configVersion: string;
			tier: string;
			reliable: boolean;
			pointResults: unknown;
			createdAt: string;
		}): Promise<void> {
			db.insert(schema.reprocessedResult)
				.values({ ...r, pointResults: JSON.stringify(r.pointResults) })
				.run();
		},

		async presentationsForTestIds(ids: readonly string[]): Promise<PresentationRow[]> {
			if (ids.length === 0) return [];
			const out: PresentationRow[] = [];
			for (const batch of chunk(ids)) {
				const rows = db.select().from(schema.presentation).where(inArray(schema.presentation.testId, batch)).orderBy(asc(schema.presentation.testId), asc(schema.presentation.seq)).all();
				out.push(...rows.map(presentationRowToDomain));
			}
			const rank = new Map(ids.map((id, index) => [id, index]));
			out.sort((a, b) => (rank.get(a.testId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.testId) ?? Number.MAX_SAFE_INTEGER) || a.seq - b.seq);
			return out;
		},

		async pointResultsForTestIds(ids: readonly string[]): Promise<PointResultRow[]> {
			if (ids.length === 0) return [];
			const out: PointResultRow[] = [];
			for (const batch of chunk(ids)) {
				const rows = db.select().from(schema.pointResult).where(inArray(schema.pointResult.testId, batch)).orderBy(asc(schema.pointResult.testId), asc(schema.pointResult.pointId)).all();
				out.push(...rows.map(pointResultRowToDomain));
			}
			const rank = new Map(ids.map((id, index) => [id, index]));
			out.sort((a, b) => (rank.get(a.testId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.testId) ?? Number.MAX_SAFE_INTEGER) || a.pointId.localeCompare(b.pointId));
			return out;
		}
	};
}
