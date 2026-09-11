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

	it('re-points tests at the server patient when the device registered the same UHID under another id', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id, 'technician');
		await repos.users.create(tech);
		const deviceId = ulid();
		const check = makeSessionCheck(deviceId, tech.id);
		const serverPatient = makePatient(site.id);
		await repos.patients.upsert(serverPatient);
		// Another device registered the same person (same UHID) with a fresh id and ran a test.
		const devicePatient = { ...makePatient(site.id), uhid: serverPatient.uhid };
		const bundle = makeTestBundle(devicePatient.id, tech.id, deviceId, check.id);
		const res = await handleSyncPush(repos, { deviceId, clientTimeUtc: new Date().toISOString(), patients: [devicePatient], sessionChecks: [check], tests: [bundle] }, new Date());
		expect(res.accepted).toEqual(expect.arrayContaining([{ entity: 'patient', entityId: devicePatient.id, conflict: true }, { entity: 'test', entityId: bundle.test.id, conflict: false }]));
		const stored = await repos.tests.byId(bundle.test.id);
		expect(stored?.patientId).toBe(serverPatient.id);
	});

	it('a bundle the database refuses is reported as a conflict without failing the push', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id, 'technician');
		await repos.users.create(tech);
		const deviceId = ulid();
		const check = makeSessionCheck(deviceId, tech.id);
		const patient = makePatient(site.id);
		const orphan = makeTestBundle(ulid(), tech.id, deviceId, check.id); // patient never pushed
		const good = makeTestBundle(patient.id, tech.id, deviceId, check.id);
		const res = await handleSyncPush(repos, { deviceId, clientTimeUtc: new Date().toISOString(), patients: [patient], sessionChecks: [check], tests: [orphan, good] }, new Date());
		expect(res.accepted.find((a) => a.entityId === orphan.test.id)?.conflict).toBe(true);
		expect(res.accepted.find((a) => a.entityId === good.test.id)?.conflict).toBe(false);
		expect(await repos.tests.byId(good.test.id)).not.toBeNull();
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
