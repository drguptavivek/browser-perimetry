/** Drizzle implementation of PatientRepo, plus a batch `byIds` used by the dashboard aggregator to avoid N+1 lookups. */
import { and, eq, inArray, like, or } from 'drizzle-orm';
import type { PatientRecord } from '../../domain';
import type { PatientRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';
import { chunk, clampLimit, likePattern } from './util';
import { RepositoryConflictError } from '../errors';

export interface PatientExportRepo extends PatientRepo {
	byIds(ids: readonly string[]): Promise<PatientRecord[]>;
}

// `sex` is an untyped text column in the schema, so Drizzle infers `string`; narrow it here.
type PatientRow = typeof schema.patient.$inferSelect;
function toPatientRecord(row: PatientRow): PatientRecord {
	return { ...row, sex: row.sex as PatientRecord['sex'] };
}

export function createPatientRepo(db: Db): PatientExportRepo {
	return {
		async byId(id: string): Promise<PatientRecord | null> {
			const row = db.select().from(schema.patient).where(eq(schema.patient.id, id)).get();
			return row ? toPatientRecord(row) : null;
		},

		async byIds(ids: readonly string[]): Promise<PatientRecord[]> {
			if (ids.length === 0) return [];
			const out: PatientRecord[] = [];
			for (const batch of chunk(ids)) {
				out.push(...db.select().from(schema.patient).where(inArray(schema.patient.id, batch)).all().map(toPatientRecord));
			}
			return out;
		},

		async byUhid(siteId: string, uhid: string): Promise<PatientRecord | null> {
			const row = db
				.select()
				.from(schema.patient)
				.where(and(eq(schema.patient.siteId, siteId), eq(schema.patient.uhid, uhid)))
				.get();
			return row ? toPatientRecord(row) : null;
		},

		async search(siteId: string, query: string, limit?: number): Promise<PatientRecord[]> {
			const n = clampLimit(limit, 20, 50);
			const pattern = likePattern(query);
			return db
				.select()
				.from(schema.patient)
				.where(
					and(eq(schema.patient.siteId, siteId), or(like(schema.patient.uhid, pattern), like(schema.patient.name, pattern)))
				)
				.limit(n)
				.all()
				.map(toPatientRecord);
		},

		async upsert(p: PatientRecord): Promise<{ conflict: boolean; serverId: string }> {
			return db.transaction((tx) => {
				const byId = tx.select({ id: schema.patient.id }).from(schema.patient).where(eq(schema.patient.id, p.id)).get();
				if (byId) {
					const existing = tx.select({ siteId: schema.patient.siteId, uhid: schema.patient.uhid }).from(schema.patient).where(eq(schema.patient.id, p.id)).get();
					if (!existing || existing.siteId !== p.siteId || existing.uhid !== p.uhid) {
						throw new RepositoryConflictError('Patient id is already assigned to another site or UHID');
					}
					tx.update(schema.patient)
						.set({ name: p.name, age: p.age, sex: p.sex, updatedAt: p.updatedAt })
						.where(eq(schema.patient.id, p.id))
						.run();
					return { conflict: false, serverId: p.id };
				}
				const bySiteUhid = tx
					.select({ id: schema.patient.id })
					.from(schema.patient)
					.where(and(eq(schema.patient.siteId, p.siteId), eq(schema.patient.uhid, p.uhid)))
					.get();
				if (bySiteUhid) {
					return { conflict: true, serverId: bySiteUhid.id };
				}
				tx.insert(schema.patient).values(p).run();
				return { conflict: false, serverId: p.id };
			});
		}
	};
}
