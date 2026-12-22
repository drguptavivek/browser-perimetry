/** PostgreSQL Drizzle client. This module is part of the database boundary. */
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as schema from './schema.pg';

export type PgDb = NodePgDatabase<typeof schema>;

export interface PgContext {
	readonly pool: Pool;
	readonly ready: Promise<{ db: PgDb; pool: Pool }>;
	readonly migrationError: unknown;
	close(): Promise<void>;
}

function migrationsFolder(): string {
	const fromModuleUrl = new URL('./migrations/pg', import.meta.url).pathname;
	if (existsSync(fromModuleUrl)) return fromModuleUrl;
	return join(process.cwd(), 'src/lib/db/migrations/pg');
}

export function createPgContext(url: string): PgContext {
	const pool = new Pool({ connectionString: url });
	// The pool replaces failed idle connections; do not permanently poison subsequent queries.
	pool.on('error', (error) => {
		console.error('PostgreSQL idle connection failed', { code: (error as Error & { code?: string }).code ?? 'unknown' });
	});
	const db = drizzle(pool, { schema });
	let migrationError: unknown;
	let closePromise: Promise<void> | null = null;
	const close = (): Promise<void> => {
		closePromise ??= pool.end();
		return closePromise;
	};
	const ready = migrate(db, { migrationsFolder: migrationsFolder() })
		.then(() => ({ db, pool }))
		.catch(async (error) => {
			migrationError = error;
			await close();
			return { db, pool };
		});
	return {
		pool,
		ready,
		close,
		get migrationError() {
			return migrationError;
		}
	};
}

let processContext: PgContext | null = null;
let processUrl: string | null = null;

export function getPgContext(url: string): PgContext {
	if (processContext && processUrl !== url) throw new Error('PostgreSQL database URL changed while the process pool is open; close the database first');
	if (!processContext) {
		processContext = createPgContext(url);
		processUrl = url;
	}
	return processContext;
}

export async function closePgDb(): Promise<void> {
	const context = processContext;
	processContext = null;
	processUrl = null;
	if (!context) return;
	await context.close();
}

export { schema };
