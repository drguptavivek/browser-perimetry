#!/usr/bin/env node
/**
 * Seeds the local dev database (one site, one admin/supervisor/technician account, one device).
 * Run with `node scripts/seed.mjs`. There is no `npm run seed` script wired up because package.json
 * is out of scope for this change — see the deviation note in the implementation report.
 *
 * See scripts/backup.mjs for why this boots Vite in middleware mode rather than importing the
 * TypeScript source with plain `node`: src/lib/server/seed.ts (and everything it imports from
 * src/lib/db) uses SvelteKit's bundler-style extensionless relative imports, which Node's own ESM
 * resolver cannot follow even with `--experimental-strip-types`.
 */
import { createServer } from 'vite';

async function main() {
	const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
	try {
		const { seed } = await server.ssrLoadModule('/src/lib/server/seed.ts');
		await seed();
		console.log('seed complete: site DEMO, users admin/admin123, supervisor/super123, tech/tech123');
	} finally {
		try {
			const { closeDb } = await server.ssrLoadModule('/src/lib/db/client.ts');
			await closeDb();
		} finally {
			await server.close();
		}
	}
}

main().catch((err) => {
	console.error('seed failed:', err);
	process.exitCode = 1;
});
