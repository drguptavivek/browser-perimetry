/**
 * Database engine boundary. Nothing outside src/lib/db may import this file or the drivers.
 * SQLite (better-sqlite3, WAL) by default; Postgres when DATABASE_URL uses postgres:// or postgresql://.
 */
import { drizzle as drizzleSqlite, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator';
import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as schema from './schema';
import { closePgDb } from './client.pg';

export type Db = BetterSQLite3Database<typeof schema>;

let db: Db | null = null;
let raw: Database.Database | null = null;

export function databaseUrl(): string {
	return process.env.DATABASE_URL ?? './data/perimetry.db';
}

export function isPostgresUrl(url: string): boolean {
	return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

/**
 * `import.meta.url`-relative resolution (the original approach) works under Vite (dev, vitest,
 * the seed/backup scripts) because modules are served from their source location, but breaks once
 * adapter-node bundles this file into build/server/chunks/** — the .sql files are plain migration
 * content, not a JS import, so Rollup doesn't move them alongside the chunk, and the relative path
 * no longer points anywhere. Falling back to a path relative to the process's cwd matches this
 * project's deployment model (the whole checkout, `src` included, runs `node build/index.js` from
 * its own root) and matches `databaseUrl()`'s own default, which is already cwd-relative.
 */
function migrationsFolder(): string {
	const fromModuleUrl = new URL('./migrations/sqlite', import.meta.url).pathname;
	if (existsSync(fromModuleUrl)) return fromModuleUrl;
	return join(process.cwd(), 'src/lib/db/migrations/sqlite');
}

export function getDb(): Db {
	if (db) return db;
	const url = databaseUrl();
	if (isPostgresUrl(url)) {
		throw new Error('PostgreSQL is selected by DATABASE_URL; use getRepos() for the repository boundary');
	}
	mkdirSync(dirname(url), { recursive: true });
	raw = new Database(url);
	raw.pragma('journal_mode = WAL');
	raw.pragma('foreign_keys = ON');
	raw.pragma('busy_timeout = 5000');
	db = drizzleSqlite(raw, { schema });
	migrateSqlite(db, { migrationsFolder: migrationsFolder() });
	return db;
}

/** For tests: an isolated in-memory database with migrations applied. */
export function createMemoryDb(): Db {
	const mem = new Database(':memory:');
	mem.pragma('foreign_keys = ON');
	const d = drizzleSqlite(mem, { schema });
	migrateSqlite(d, { migrationsFolder: migrationsFolder() });
	return d;
}

/** Nightly file backup: SQLite online backup API into `dest`. */
export async function backupTo(dest: string): Promise<void> {
	if (isPostgresUrl(databaseUrl())) throw new Error('SQLite online backup is unavailable for PostgreSQL; use pg_dump');
	if (!raw) getDb();
	mkdirSync(dirname(dest), { recursive: true });
	await raw!.backup(dest);
}

/** Close the process-wide database connection, primarily for scripts and tests. */
export async function closeDb(): Promise<void> {
	if (raw) {
		raw.close();
		raw = null;
		db = null;
	}
	await closePgDb();
}

export { schema };
