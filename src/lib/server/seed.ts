/**
 * Demo data for local development: one site (DEMO), one admin/supervisor/technician account each,
 * and one device. Safe to run repeatedly — every step looks for an existing row before creating
 * one, so re-running never duplicates data. Invoked via `node scripts/seed.mjs`.
 */
import { ulid } from 'ulid';
import { getDb } from '../db/client';
import { getRepos } from '../db';
import { hashPassword } from './auth/local';
import type { Role, SiteRecord, UserRecord } from '../domain';

const SITE_CODE = 'DEMO';
const DEMO_DEVICE_LABEL = 'Demo Device';

async function ensureSite(repos: ReturnType<typeof getRepos>): Promise<SiteRecord> {
	const existing = await repos.sites.byCode(SITE_CODE);
	if (existing) return existing;
	const site: SiteRecord = { id: ulid(), name: 'Demo Site', code: SITE_CODE };
	await repos.sites.create(site);
	return site;
}

async function ensureUser(repos: ReturnType<typeof getRepos>, username: string, password: string, role: Role, siteId: string): Promise<UserRecord> {
	const existing = await repos.users.byUsername(username);
	if (existing) return existing;
	const user: UserRecord = {
		id: ulid(),
		username,
		passwordHash: await hashPassword(password),
		oidcSubject: null,
		role,
		siteId,
		active: true,
		createdAt: new Date().toISOString()
	};
	await repos.users.create(user);
	return user;
}

async function ensureDemoDevice(repos: ReturnType<typeof getRepos>, siteId: string): Promise<void> {
	const existing = (await repos.devices.list(siteId)).find((d) => d.label === DEMO_DEVICE_LABEL);
	if (existing) return;
	const now = new Date().toISOString();
	await repos.devices.upsert({
		id: ulid(),
		siteId,
		label: DEMO_DEVICE_LABEL,
		diagonalIn: 23.8,
		cssWidth: 1920,
		cssHeight: 1080,
		dpr: 1,
		platform: 'seed-script',
		userAgent: 'seed-script',
		measuredRefreshHz: 60,
		createdAt: now,
		lastSeen: now
	});
}

export async function seed(): Promise<void> {
	const repos = getRepos(getDb());
	const site = await ensureSite(repos);
	await ensureUser(repos, 'admin', 'admin123', 'admin', site.id);
	await ensureUser(repos, 'supervisor', 'super123', 'supervisor', site.id);
	await ensureUser(repos, 'tech', 'tech123', 'technician', site.id);
	await ensureDemoDevice(repos, site.id);
}
