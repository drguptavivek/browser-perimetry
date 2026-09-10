// Generates src/lib/db/schema.pg.ts from schema.ts so the two engines stay in lock-step.
import { readFileSync, writeFileSync } from 'node:fs';
let s = readFileSync('src/lib/db/schema.ts', 'utf8');
s = s.replace(/\/\*\*[\s\S]*?\*\/\n/, `/**
 * GENERATED from schema.ts by scripts/gen-pg-schema.mjs — do not edit by hand.
 * Postgres mirror of the SQLite schema: identical table and column names; only column types differ.
 */
`);
s = s.replace("import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';",
	"import { boolean, doublePrecision, index, integer, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';");
s = s.replace(/sqliteTable\(/g, 'pgTable(');
s = s.replace(/integer\('([a-z_0-9]+)', \{ mode: 'boolean' \}\)/g, "boolean('$1')");
s = s.replace(/\breal\(/g, 'doublePrecision(');
writeFileSync('src/lib/db/schema.pg.ts', s);
console.log('wrote src/lib/db/schema.pg.ts');
