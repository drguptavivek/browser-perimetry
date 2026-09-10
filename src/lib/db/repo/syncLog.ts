/** Drizzle implementation of SyncLogRepo: an append-only audit trail of what each device pushed. */
import { desc, eq } from 'drizzle-orm';
import type { SyncLogRow } from '../../domain';
import type { SyncLogRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';
import { clampLimit } from './util';

export function createSyncLogRepo(db: Db): SyncLogRepo {
	return {
		async append(rows: SyncLogRow[]): Promise<void> {
			if (rows.length === 0) return;
			db.insert(schema.syncLog).values(rows).run();
		},

		async list(filter: { deviceId?: string; limit?: number }): Promise<SyncLogRow[]> {
			const n = clampLimit(filter.limit, 100, 500);
			const q = db.select().from(schema.syncLog);
			// `entity` is an untyped text column, so Drizzle infers `string`; see the note in repo/test.ts.
			return (filter.deviceId ? q.where(eq(schema.syncLog.deviceId, filter.deviceId)) : q)
				.orderBy(desc(schema.syncLog.pushedAt))
				.limit(n)
				.all() as SyncLogRow[];
		}
	};
}
