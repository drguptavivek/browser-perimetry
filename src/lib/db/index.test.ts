import { describe, expect, it } from 'vitest';
import { createMemoryDb } from './client';
import { getRepos } from './index';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from '../server/test-support/fixtures';

describe('TestRepo.insertBundle', () => {
	it('is idempotent: re-pushing the same test id writes nothing and reports duplicate', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id, 'technician');
		await repos.users.create(tech);
		const device = makeDevice(site.id);
		await repos.devices.upsert(device);
		const check = makeSessionCheck(device.id, tech.id);
		await repos.sessionChecks.upsert(check);
		const patient = makePatient(site.id);
		await repos.patients.upsert(patient);

		const bundle = makeTestBundle(patient.id, tech.id, device.id, check.id);

		const first = await repos.tests.insertBundle(bundle);
		expect(first).toEqual({ duplicate: false });

		const second = await repos.tests.insertBundle(bundle);
		expect(second).toEqual({ duplicate: true });

		const stored = await repos.tests.list({});
		expect(stored).toHaveLength(1);
		expect(stored[0].id).toBe(bundle.test.id);
	});
});

describe('PatientRepo.upsert', () => {
	it('same id updates name/age/sex/updatedAt in place', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const original = makePatient(site.id, { name: 'Original', age: 30 });
		expect(await repos.patients.upsert(original)).toEqual({ conflict: false, serverId: original.id });

		const patch = { ...original, name: 'Renamed', age: 31, updatedAt: new Date().toISOString() };
		expect(await repos.patients.upsert(patch)).toEqual({ conflict: false, serverId: original.id });

		const fetched = await repos.patients.byId(original.id);
		expect(fetched?.name).toBe('Renamed');
		expect(fetched?.age).toBe(31);
	});

	it('a different id with the same (siteId, uhid) conflicts and keeps the server row', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const original = makePatient(site.id, { uhid: 'DUP-1', name: 'Kept' });
		await repos.patients.upsert(original);

		const impostor = makePatient(site.id, { uhid: 'DUP-1', name: 'Should not land' });
		const result = await repos.patients.upsert(impostor);
		expect(result).toEqual({ conflict: true, serverId: original.id });

		expect((await repos.patients.byId(original.id))?.name).toBe('Kept');
		expect(await repos.patients.byId(impostor.id)).toBeNull();
	});
});

describe('UserRepo revocation', () => {
	it('reports deactivated users as revoked and excludes them from active status implicitly', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const active = makeUser(site.id, 'technician');
		const toRevoke = makeUser(site.id, 'technician');
		await repos.users.create(active);
		await repos.users.create(toRevoke);

		expect(await repos.users.revokedSince(null)).toEqual([]);

		await repos.users.update(toRevoke.id, { active: false });

		expect(await repos.users.revokedSince(null)).toEqual([toRevoke.id]);
		const siteUsers = await repos.users.list(site.id);
		expect(siteUsers.find((u) => u.id === toRevoke.id)?.active).toBe(false);
		expect(siteUsers.find((u) => u.id === active.id)?.active).toBe(true);
	});
});
