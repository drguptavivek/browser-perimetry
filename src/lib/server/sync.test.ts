import { describe, expect, it } from 'vitest';
import { ulid } from 'ulid';
import { createMemoryDb } from '../db/client';
import { getRepos } from '../db';
import { handleSyncPush } from './sync';
import { makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from './test-support/fixtures';
import type { SyncPushRequest } from '../domain';

describe('handleSyncPush', () => {
	it('auto-registers an unseen device, then does not duplicate a test pushed twice', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id, 'technician');
		await repos.users.create(tech);

		const deviceId = ulid();
		const patient = makePatient(site.id);
		const check = makeSessionCheck(deviceId, tech.id);
		const bundle = makeTestBundle(patient.id, tech.id, deviceId, check.id);

		const payload: SyncPushRequest = {
			deviceId,
			clientTimeUtc: new Date(Date.now() - 5000).toISOString(),
			patients: [patient],
			sessionChecks: [check],
			tests: [bundle]
		};

		const first = await handleSyncPush(repos, payload, new Date());
		expect(first.accepted).toEqual(
			expect.arrayContaining([
				{ entity: 'patient', entityId: patient.id, conflict: false },
				{ entity: 'session_check', entityId: check.id, conflict: false },
				{ entity: 'test', entityId: bundle.test.id, conflict: false }
			])
		);
		expect(first.clockOffsetMs).toBeGreaterThanOrEqual(4000);

		const device = await repos.devices.byId(deviceId);
		expect(device?.siteId).toBe(site.id); // auto-registered from the technician's site

		const second = await handleSyncPush(repos, payload, new Date());
		expect(second.accepted.filter((a) => a.entity === 'test')).toHaveLength(1);

		const stored = await repos.tests.list({});
		expect(stored).toHaveLength(1);
	});

	it('reports deactivated users at the device site as revoked', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id, 'technician');
		const toRevoke = makeUser(site.id, 'technician', { active: false });
		await repos.users.create(tech);
		await repos.users.create(toRevoke);

		const deviceId = ulid();
		const check = makeSessionCheck(deviceId, tech.id);
		const payload: SyncPushRequest = { deviceId, clientTimeUtc: new Date().toISOString(), patients: [], sessionChecks: [check], tests: [] };

		const result = await handleSyncPush(repos, payload, new Date());
		expect(result.revokedUserIds).toEqual([toRevoke.id]);
		expect(result.configVersion).toMatch(/^protocol@/);
	});
});
