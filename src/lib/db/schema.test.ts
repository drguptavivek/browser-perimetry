import { describe, expect, it } from 'vitest';
import { getTableColumns, getTableName } from 'drizzle-orm';
import * as sqlite from './schema';
import * as pg from './schema.pg';

describe('schema portability', () => {
	it('SQLite and Postgres schemas have identical tables and column names', () => {
		const names = (m: Record<string, unknown>) => Object.keys(m).sort();
		expect(names(pg as never)).toEqual(names(sqlite as never));
		for (const key of names(sqlite as never)) {
			const a = (sqlite as never as Record<string, never>)[key];
			const b = (pg as never as Record<string, never>)[key];
			expect(getTableName(b)).toBe(getTableName(a));
			const ca = Object.fromEntries(Object.entries(getTableColumns(a)).map(([k, c]) => [k, (c as { name: string }).name]));
			const cb = Object.fromEntries(Object.entries(getTableColumns(b)).map(([k, c]) => [k, (c as { name: string }).name]));
			expect(cb).toEqual(ca);
		}
	});
	it('migrations contain no engine-specific SQL', async () => {
		const fs = await import('node:fs');
		const files = fs.readdirSync('src/lib/db/migrations/sqlite').filter((f) => f.endsWith('.sql'));
		expect(files.length).toBeGreaterThan(0);
		for (const f of files) {
			const sql = fs.readFileSync(`src/lib/db/migrations/sqlite/${f}`, 'utf8');
			expect(sql).not.toMatch(/AUTOINCREMENT|strftime|json_extract|datetime\(|random\(\)/i);
		}
	});
});
