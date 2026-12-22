import { describe, expect, it, vi } from 'vitest';
import { ulid } from 'ulid';
import { createMemoryDb } from '../db/client';
import { getRepos } from '../db';
import { handleSyncPush } from './sync';
import { makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from './test-support/fixtures';
import type { SyncPushRequest } from '../domain';
import { isSyncPushRequest } from './validation';

describe('handleSyncPush', () => {
	it('rejects duplicate identities before writes can produce ambiguous acknowledgements', () => {
		const patient = makePatient('site');
		expect(isSyncPushRequest({ deviceId: 'device', clientTimeUtc: new Date().toISOString(), patients: [patient, patient], sessionChecks: [], tests: [] })).toBe(false);
	});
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
				expect.objectContaining({ entity: 'patient', entityId: patient.id, conflict: false, status: 'accepted' }),
				expect.objectContaining({ entity: 'session_check', entityId: check.id, conflict: false, status: 'accepted' }),
				expect.objectContaining({ entity: 'test', entityId: bundle.test.id, conflict: false, status: 'accepted' })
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
		expect(res.accepted).toEqual(expect.arrayContaining([
			expect.objectContaining({ entity: 'patient', entityId: devicePatient.id, conflict: true, status: 'accepted', serverId: serverPatient.id }),
			expect.objectContaining({ entity: 'test', entityId: bundle.test.id, conflict: false, status: 'accepted' })
		]));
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
		expect(res.accepted.find((a) => a.entityId === orphan.test.id)?.status).toBe('conflict');
		expect(res.accepted.find((a) => a.entityId === good.test.id)?.conflict).toBe(false);
		expect(await repos.tests.byId(good.test.id)).not.toBeNull();
	});

	it('keeps transient parent failures retryable and accepts unrelated records', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id);
		await repos.users.create(tech);
		const deviceId = ulid();
		const check = makeSessionCheck(deviceId, tech.id);
		const failing = makePatient(site.id);
		const good = makePatient(site.id);
		const bundle = makeTestBundle(failing.id, tech.id, deviceId, check.id);
		const upsert = repos.patients.upsert.bind(repos.patients);
		vi.spyOn(repos.patients, 'upsert').mockImplementation(async (patient) => {
			if (patient.id === failing.id) throw Object.assign(new Error('private database details'), { code: 'SQLITE_BUSY' });
			return upsert(patient);
		});
		const res = await handleSyncPush(repos, { deviceId, clientTimeUtc: new Date().toISOString(), patients: [failing, good], sessionChecks: [check], tests: [bundle] }, new Date());
		expect(res.accepted.find((a) => a.entityId === failing.id)?.status).toBe('retry');
		expect(res.accepted.find((a) => a.entityId === bundle.test.id)?.status).toBe('retry');
		expect(res.accepted.find((a) => a.entityId === good.id)?.status).toBe('accepted');
		expect(JSON.stringify(res)).not.toContain('private database details');
		expect(await repos.tests.byId(bundle.test.id)).toBeNull();
	});

	it('registers a device for an authenticated patient-only push', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const patient = makePatient(site.id);
		const deviceId = ulid();
		const res = await handleSyncPush(repos, { deviceId, clientTimeUtc: new Date().toISOString(), patients: [patient], sessionChecks: [], tests: [] }, new Date(), site.id);
		expect(res.accepted.find((a) => a.entityId === deviceId)?.status).toBe('accepted');
		expect(await repos.patients.byId(patient.id)).toEqual(patient);
	});

	it('rejects cross-site patient identities without overwriting the existing row', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		const other = makeSite();
		await repos.sites.create(site);
		await repos.sites.create(other);
		const existing = makePatient(other.id);
		await repos.patients.upsert(existing);
		const res = await handleSyncPush(repos, { deviceId: ulid(), clientTimeUtc: new Date().toISOString(), patients: [{ ...existing, siteId: site.id, name: 'Overwrite' }], sessionChecks: [], tests: [] }, new Date(), site.id);
		expect(res.accepted.find((a) => a.entityId === existing.id)?.status).toBe('conflict');
		expect(await repos.patients.byId(existing.id)).toEqual(existing);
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
