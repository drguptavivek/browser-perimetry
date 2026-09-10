import { defineConfig } from 'drizzle-kit';

/** Postgres portability config: `npx drizzle-kit generate --config drizzle.pg.config.ts` / `migrate`. CI runs this against a Postgres service. */
export default defineConfig({
	dialect: 'postgresql',
	schema: './src/lib/db/schema.pg.ts',
	out: './src/lib/db/migrations/pg',
	dbCredentials: { url: process.env.PG_DATABASE_URL ?? 'postgres://perimetry:perimetry@localhost:5432/perimetry' }
});
