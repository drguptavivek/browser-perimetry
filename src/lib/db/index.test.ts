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

describe('bundle size and export reads', () => {
	it('writes 20,000 presentations atomically and exports beyond the normal list cap', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		const tech = makeUser(site.id, 'technician');
		const device = makeDevice(site.id);
		const check = makeSessionCheck(device.id, tech.id);
		const patient = makePatient(site.id);
		await repos.sites.create(site);
		await repos.users.create(tech);
		await repos.devices.upsert(device);
		await repos.sessionChecks.upsert(check);
		await repos.patients.upsert(patient);

		for (let i = 0; i < 1001; i++) {
			await repos.tests.insertBundle(makeTestBundle(patient.id, tech.id, device.id, check.id, { testDate: `2024-01-${String((i % 28) + 1).padStart(2, '0')}` }));
		}
		expect(await repos.tests.exportList({ siteId: site.id })).toHaveLength(1001);
		expect(await repos.tests.list({ siteId: site.id })).toHaveLength(100);

		const large = makeTestBundle(patient.id, tech.id, device.id, check.id);
		large.presentations = Array.from({ length: 20_000 }, (_, seq) => ({
			testId: large.test.id,
			seq,
			kind: 'stimulus' as const,
			pointId: `P${seq}`,
			xDeg: 0,
			yDeg: 0,
			xPx: null,
			yPx: null,
			contrast: 1,
			stimulusDiameterDeg: 0.43,
			windowMs: 1500,
			rgbRendered: null,
			onsetMs: seq,
			offsetMs: seq + 200,
			framesShown: 1,
			frameIntervalMsMean: 16,
			frameIntervalMsMax: 16,
			responseMs: null,
			responseSource: null,
			isiMs: 500,
			passNumber: 1,
			classificationPass: 'screen1' as const
		}));
		await repos.tests.insertBundle(large);
		expect((await repos.tests.bundle(large.test.id))?.presentations).toHaveLength(20_000);

		const failed = makeTestBundle(patient.id, tech.id, device.id, check.id);
		failed.presentations = Array.from({ length: 101 }, (_, seq) => ({
			testId: failed.test.id,
			seq: seq === 100 ? 0 : seq,
			kind: 'stimulus' as const,
			pointId: `F${seq}`,
			xDeg: 0,
			yDeg: 0,
			xPx: null,
			yPx: null,
			contrast: 1,
			stimulusDiameterDeg: 0.43,
			windowMs: 1500,
			rgbRendered: null,
			onsetMs: seq,
			offsetMs: seq + 200,
			framesShown: 1,
			frameIntervalMsMean: 16,
			frameIntervalMsMax: 16,
			responseMs: null,
			responseSource: null,
			isiMs: 500,
			passNumber: 1,
			classificationPass: 'screen1' as const
		}));
		await expect(repos.tests.insertBundle(failed)).rejects.toThrow();
		expect(await repos.tests.byId(failed.test.id)).toBeNull();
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
