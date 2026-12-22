/** Drizzle implementation of SessionCheckRepo. `list` joins device to support the site-scoped filter. */
import { and, asc, eq, gte, lt } from 'drizzle-orm';
import type { SessionCheckRecord } from '../../domain';
import type { SessionCheckRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';
import { dateRangeToTimestampBounds } from './util';

export function createSessionCheckRepo(db: Db): SessionCheckRepo {
	return {
		async upsert(c: SessionCheckRecord): Promise<void> {
			db.transaction((tx) => {
				const existing = tx.select({ id: schema.sessionCheck.id }).from(schema.sessionCheck).where(eq(schema.sessionCheck.id, c.id)).get();
				if (existing) {
					tx.update(schema.sessionCheck)
						.set({
							deviceId: c.deviceId,
							displayId: c.displayId ?? null,
							technicianId: c.technicianId,
							gamma1: c.gamma1,
							gamma2: c.gamma2,
							gammaUsed: c.gammaUsed,
							gammaSource: c.gammaSource,
							darkStepsOk: c.darkStepsOk,
							angleOk: c.angleOk,
							ambientOk: c.ambientOk,
							timestamp: c.timestamp
						})
						.where(eq(schema.sessionCheck.id, c.id))
						.run();
				} else {
					tx.insert(schema.sessionCheck).values(c).run();
				}
			});
		},

		async byId(id: string): Promise<SessionCheckRecord | null> {
			const row = db.select().from(schema.sessionCheck).where(eq(schema.sessionCheck.id, id)).get();
			return row ?? null;
		},

		async list(filter: { siteId?: string; from?: string; to?: string }): Promise<SessionCheckRecord[]> {
			const { gte: gteBound, lt: ltBound } = dateRangeToTimestampBounds(filter.from, filter.to);
			const conditions = [];
			if (gteBound) conditions.push(gte(schema.sessionCheck.timestamp, gteBound));
			if (ltBound) conditions.push(lt(schema.sessionCheck.timestamp, ltBound));

			if (!filter.siteId) {
				const q = db.select().from(schema.sessionCheck).orderBy(asc(schema.sessionCheck.timestamp), asc(schema.sessionCheck.id));
				return (conditions.length ? q.where(and(...conditions)) : q).all();
			}
			const rows = db
				.select({ sc: schema.sessionCheck })
				.from(schema.sessionCheck)
				.innerJoin(schema.device, eq(schema.sessionCheck.deviceId, schema.device.id))
				.where(and(eq(schema.device.siteId, filter.siteId), ...conditions))
				.orderBy(asc(schema.sessionCheck.timestamp), asc(schema.sessionCheck.id))
				.all();
			return rows.map((r) => r.sc);
		}
	};
}
