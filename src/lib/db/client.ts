/**
 * Database engine boundary. Nothing outside src/lib/db may import this file or the drivers.
 * SQLite (better-sqlite3, WAL) by default; Postgres when DATABASE_URL starts with postgres://.
 */
import { drizzle as drizzleSqlite, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as schema from './schema';

export type Db = BetterSQLite3Database<typeof schema>;

let db: Db | null = null;
let raw: Database.Database | null = null;

export function databaseUrl(): string {
	return process.env.DATABASE_URL ?? './data/perimetry.db';
}

export function getDb(): Db {
	if (db) return db;
	const url = databaseUrl();
	if (url.startsWith('postgres')) {
		throw new Error('Postgres runtime driver is wired in src/lib/db/client.pg.ts; set DB_ENGINE=pg to use it');
	}
	mkdirSync(dirname(url), { recursive: true });
	raw = new Database(url);
	raw.pragma('journal_mode = WAL');
	raw.pragma('foreign_keys = ON');
	raw.pragma('busy_timeout = 5000');
	db = drizzleSqlite(raw, { schema });
	migrateSqlite(db, { migrationsFolder: new URL('./migrations/sqlite', import.meta.url).pathname });
	return db;
}

/** For tests: an isolated in-memory database with migrations applied. */
export function createMemoryDb(): Db {
	const mem = new Database(':memory:');
	mem.pragma('foreign_keys = ON');
	const d = drizzleSqlite(mem, { schema });
	migrateSqlite(d, { migrationsFolder: new URL('./migrations/sqlite', import.meta.url).pathname });
	return d;
}

/** Nightly file backup: SQLite online backup API into `dest`. */
export async function backupTo(dest: string): Promise<void> {
	if (!raw) getDb();
	mkdirSync(dirname(dest), { recursive: true });
	await raw!.backup(dest);
}

export { schema };
