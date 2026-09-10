#!/usr/bin/env node
/**
 * One-shot backup runner for cron/systemd-timer use (the in-process nightly scheduler in
 * src/lib/server/backup.ts covers the long-running server itself).
 *
 * src/lib/server/backup.ts is plain TypeScript written against SvelteKit's bundler-style module
 * resolution (extensionless relative imports), which plain `node` cannot resolve on its own even
 * with `--experimental-strip-types` — Node's ESM resolver requires explicit extensions. Vite
 * already knows how to resolve this project's modules, so we boot it in middleware mode purely as
 * a module loader (no HTTP server is started) and use it to import the real implementation.
 */
import { createServer } from 'vite';

async function main() {
	const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
	try {
		const { runBackup } = await server.ssrLoadModule('/src/lib/server/backup.ts');
		const dest = await runBackup();
		console.log(`backup written to ${dest}`);
	} finally {
		await server.close();
	}
}

main().catch((err) => {
	console.error('backup failed:', err);
	process.exitCode = 1;
});
