/**
 * Repository factory. This is the only file outside `src/lib/db/repo/**` that route handlers and
 * server services should import for data access — `getRepos()` wires the Drizzle implementations
 * against a `Db` (defaulting to the process-wide `getDb()`, or an injected `createMemoryDb()` for tests).
 */
import type { Repos } from './repositories';
import type { Db } from './client';
import { getDb } from './client';
import { databaseUrl, isPostgresUrl } from './client';
import { getPgContext } from './client.pg';
import { createPostgresRepos } from './repo/postgres';
import { createSiteRepo } from './repo/site';
import { createUserRepo } from './repo/user';
import { createSessionRepo } from './repo/session';
import { createDeviceRepo } from './repo/device';
import { createPatientRepo, type PatientExportRepo } from './repo/patient';
import { createSessionCheckRepo } from './repo/sessionCheck';
import { createTestRepo, type TestExportRepo } from './repo/test';
import { createSyncLogRepo } from './repo/syncLog';
import { createSiteConfigRepo, type SiteConfigRepo } from './repo/siteConfig';

/**
 * `Repos` plus capabilities not declared in repositories.ts: batch presentation/point-result reads
 * for the exporters and dashboard, and the site-learning config table. Structurally still a `Repos`.
 */
export interface AppRepos extends Repos {
	tests: TestExportRepo;
	patients: PatientExportRepo;
	siteConfigs: SiteConfigRepo;
}


export function getRepos(db?: Db): AppRepos {
	if (!db && isPostgresUrl(databaseUrl())) return createPostgresRepos(getPgContext(databaseUrl()));
	const sqliteDb = db ?? getDb();
	return {
		sites: createSiteRepo(sqliteDb),
		users: createUserRepo(sqliteDb),
		sessions: createSessionRepo(sqliteDb),
		devices: createDeviceRepo(sqliteDb),
		patients: createPatientRepo(sqliteDb),
		sessionChecks: createSessionCheckRepo(sqliteDb),
		tests: createTestRepo(sqliteDb),
		syncLog: createSyncLogRepo(sqliteDb),
		siteConfigs: createSiteConfigRepo(sqliteDb)
	};
}

export type { Repos } from './repositories';
