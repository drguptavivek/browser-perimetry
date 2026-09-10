/**
 * Site-learning config repo (protocol section 8: per-site hill-of-vision proposals, approved by a
 * supervisor before they take effect). Not part of `Repos` in repositories.ts — that file is owned
 * by another agent and lists only the core domain repos — so this is exposed as an addition on
 * `AppRepos` (see src/lib/db/index.ts) rather than by editing repositories.ts.
 */
import { and, desc, eq, ne } from 'drizzle-orm';
import type { Db } from '../client';
import { schema } from '../client';

export type SiteConfigStatus = 'proposed' | 'approved' | 'retired';

export interface SiteConfigRecord {
	id: string;
	siteId: string;
	version: string;
	kind: string;
	payload: unknown;
	status: SiteConfigStatus;
	createdAt: string;
	approvedBy: string | null;
	approvedAt: string | null;
}

export interface SiteConfigRepo {
	list(siteId?: string): Promise<SiteConfigRecord[]>;
	byId(id: string): Promise<SiteConfigRecord | null>;
	propose(rec: { id: string; siteId: string; version: string; kind: string; payload: unknown; createdAt: string }): Promise<void>;
	/** Approves `id` and retires any other currently-approved row for the same (site, kind). */
	approve(id: string, approvedBy: string, approvedAt: string): Promise<SiteConfigRecord | null>;
}

type SiteConfigRow = typeof schema.siteConfig.$inferSelect;

function toRecord(r: SiteConfigRow): SiteConfigRecord {
	return { ...r, payload: JSON.parse(r.payload), status: r.status as SiteConfigStatus };
}

export function createSiteConfigRepo(db: Db): SiteConfigRepo {
	return {
		async list(siteId?: string): Promise<SiteConfigRecord[]> {
			const q = db.select().from(schema.siteConfig);
			const rows = (siteId ? q.where(eq(schema.siteConfig.siteId, siteId)) : q).orderBy(desc(schema.siteConfig.createdAt)).all();
			return rows.map(toRecord);
		},

		async byId(id: string): Promise<SiteConfigRecord | null> {
			const row = db.select().from(schema.siteConfig).where(eq(schema.siteConfig.id, id)).get();
			return row ? toRecord(row) : null;
		},

		async propose(rec): Promise<void> {
			db.insert(schema.siteConfig)
				.values({ ...rec, payload: JSON.stringify(rec.payload), status: 'proposed', approvedBy: null, approvedAt: null })
				.run();
		},

		async approve(id: string, approvedBy: string, approvedAt: string): Promise<SiteConfigRecord | null> {
			return db.transaction((tx) => {
				const target = tx.select().from(schema.siteConfig).where(eq(schema.siteConfig.id, id)).get();
				if (!target) return null;
				tx.update(schema.siteConfig)
					.set({ status: 'retired' })
					.where(
						and(
							eq(schema.siteConfig.siteId, target.siteId),
							eq(schema.siteConfig.kind, target.kind),
							eq(schema.siteConfig.status, 'approved'),
							ne(schema.siteConfig.id, id)
						)
					)
					.run();
				tx.update(schema.siteConfig).set({ status: 'approved', approvedBy, approvedAt }).where(eq(schema.siteConfig.id, id)).run();
				return toRecord({ ...target, status: 'approved', approvedBy, approvedAt });
			});
		}
	};
}
