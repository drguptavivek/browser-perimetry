/**
 * Nightly SQLite file backup via the online backup API (`client.backupTo`). Files land in
 * `BACKUP_DIR` (default `./data/backups`) as `perimetry-YYYYMMDD.db`; only the most recent 14 are
 * kept. `scheduleNightlyBackup()` is called once from hooks.server.ts at server startup when
 * `BACKUP_ENABLED=1`; `scripts/backup.mjs` runs a single backup on demand (e.g. from cron).
 */
import { readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { backupTo } from '../db/client';

const FILE_PATTERN = /^perimetry-\d{8}\.db$/;
const KEEP = 14;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function backupDir(): string {
	return process.env.BACKUP_DIR ?? './data/backups';
}

function backupFileName(now: Date): string {
	const y = now.getUTCFullYear();
	const m = String(now.getUTCMonth() + 1).padStart(2, '0');
	const d = String(now.getUTCDate()).padStart(2, '0');
	return `perimetry-${y}${m}${d}.db`;
}

/** Deletes the oldest backup files beyond `keep`. File names sort chronologically (fixed-width date). */
export function pruneOldBackups(keep: number = KEEP): void {
	const dir = backupDir();
	let files: string[];
	try {
		files = readdirSync(dir)
			.filter((f) => FILE_PATTERN.test(f))
			.sort();
	} catch {
		return; // no backup dir yet
	}
	for (const f of files.slice(0, Math.max(0, files.length - keep))) {
		unlinkSync(join(dir, f));
	}
}

export async function runBackup(now: Date = new Date()): Promise<string> {
	const dest = join(backupDir(), backupFileName(now));
	await backupTo(dest);
	pruneOldBackups();
	return dest;
}

let timer: NodeJS.Timeout | null = null;

/** Idempotent: a second call is a no-op. Only schedules when `BACKUP_ENABLED=1`. */
export function scheduleNightlyBackup(): void {
	if (timer || process.env.BACKUP_ENABLED !== '1') return;
	timer = setInterval(() => {
		runBackup().catch((err) => console.error('nightly backup failed', err));
	}, ONE_DAY_MS);
	timer.unref?.();
}
