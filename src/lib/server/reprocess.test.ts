import { describe, expect, it } from 'vitest';
import { createMemoryDb } from '../db/client';
import { getRepos } from '../db';
import { simulateTest } from '../psychophysics/simulation/harness';
import { FIELDS } from '../psychophysics/fixtures/fields';
import { DEFAULT_CONFIG } from '../psychophysics/config';
import { bundleFromRun } from './bundle';
import { reprocessTests } from './reprocess';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeUser } from './test-support/fixtures';

describe('reprocessTests', () => {
	it('recomputing under the original config reproduces the original tier/points and leaves the original rows untouched', async () => {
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

		const run = simulateTest({ field: FIELDS.normal, seed: 1 });
		const bundle = bundleFromRun(run.runner, {
			patientId: patient.id,
			technicianId: tech.id,
			deviceId: device.id,
			sessionCheckId: check.id,
			testDate: '2024-01-01',
			nearCorrection: false,
			fixationTarget: 'standard',
			fullscreenStatus: 'fullscreen',
			appVersion: '1.0.0',
			startedAt: new Date().toISOString(),
			durationS: run.durationMs / 1000
		});
		await repos.tests.insertBundle(bundle);
		const originalTest = await repos.tests.byId(bundle.test.id);

		const results = await reprocessTests(repos, [bundle.test.id], DEFAULT_CONFIG);

		expect(results).toHaveLength(1);
		expect(results[0].testId).toBe(bundle.test.id);
		expect(results[0].tier).toBe(originalTest?.tier);
		expect(results[0].reliable).toBe(originalTest?.reliable);
		expect(results[0].changed).toBe(false);

		// The original test row must be byte-for-byte the same after reprocessing.
		expect(await repos.tests.byId(bundle.test.id)).toEqual(originalTest);
	});

	it('silently skips ids that do not exist', async () => {
		const repos = getRepos(createMemoryDb());
		const results = await reprocessTests(repos, ['does-not-exist'], DEFAULT_CONFIG);
		expect(results).toEqual([]);
	});
});
