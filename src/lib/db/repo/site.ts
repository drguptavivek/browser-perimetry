/** Drizzle implementation of SiteRepo. Sites are few and rarely written; no pagination needed. */
import { eq } from 'drizzle-orm';
import type { SiteRecord } from '../../domain';
import type { SiteRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';

export function createSiteRepo(db: Db): SiteRepo {
	return {
		async list(): Promise<SiteRecord[]> {
			return db.select().from(schema.site).all();
		},

		async byId(id: string): Promise<SiteRecord | null> {
			const row = db.select().from(schema.site).where(eq(schema.site.id, id)).get();
			return row ?? null;
		},

		async byCode(code: string): Promise<SiteRecord | null> {
			const row = db.select().from(schema.site).where(eq(schema.site.code, code)).get();
			return row ?? null;
		},

		async create(s: SiteRecord): Promise<void> {
			db.insert(schema.site).values(s).run();
		}
	};
}
