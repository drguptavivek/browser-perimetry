import { describe, expect, it } from 'vitest';
import { createMemoryDb } from '../db/client';
import { getRepos } from '../db';
import { assessConcordance } from './concordance';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from './test-support/fixtures';
import type { PointResultRow } from '../domain';

describe('assessConcordance', () => {
	it('flags priority when a RED test has a defective point in a reported disc sector, and persists it', async () => {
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

		const bundle = makeTestBundle(patient.id, tech.id, device.id, check.id, { tier: 'RED' });
		// P14 is in the "temporal" sector per sector_map.json.
		const pointResults: PointResultRow[] = [{ testId: bundle.test.id, pointId: 'P14', classification: 'absolute', confidence: 'normal', presentationsCount: 3 }];
		await repos.tests.insertBundle({ ...bundle, pointResults });

		const result = await assessConcordance(repos, bundle.test.id, ['temporal']);
		expect(result).toEqual({ priority: true, concordantSectors: ['temporal'] });
		expect((await repos.tests.byId(bundle.test.id))?.priority).toBe(true);
	});

	it('does not flag priority for a GREEN test even with an overlapping sector', async () => {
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

		const bundle = makeTestBundle(patient.id, tech.id, device.id, check.id, { tier: 'GREEN' });
		const pointResults: PointResultRow[] = [{ testId: bundle.test.id, pointId: 'P14', classification: 'absolute', confidence: 'normal', presentationsCount: 3 }];
		await repos.tests.insertBundle({ ...bundle, pointResults });

		const result = await assessConcordance(repos, bundle.test.id, ['temporal']);
		expect(result?.priority).toBe(false);
	});

	it('returns null for an unknown test id', async () => {
		const repos = getRepos(createMemoryDb());
		expect(await assessConcordance(repos, 'missing', ['temporal'])).toBeNull();
	});
});
