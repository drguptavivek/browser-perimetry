import { describe, expect, it } from 'vitest';
import { createMemoryDb } from '../../db/client';
import { getRepos } from '../../db';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from '../test-support/fixtures';
import { fetchExportRows } from './rows';

describe('fetchExportRows', () => {
	it('fetches all scoped tests and child rows beyond the normal 1000-row list cap', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		const user = makeUser(site.id);
		const device = makeDevice(site.id);
		const check = makeSessionCheck(device.id, user.id);
		const patient = makePatient(site.id);
		await repos.sites.create(site);
		await repos.users.create(user);
		await repos.devices.upsert(device);
		await repos.sessionChecks.upsert(check);
		await repos.patients.upsert(patient);
		const orderedDeviceA = makeDevice(site.id, { id: 'device-export-a', createdAt: '2020-01-01T00:00:00.000Z', lastSeen: '2020-01-01T00:00:00.000Z' });
		const orderedDeviceB = makeDevice(site.id, { id: 'device-export-b', createdAt: '2020-01-01T00:00:00.000Z', lastSeen: '2020-01-01T00:00:00.000Z' });
		await repos.devices.upsert(orderedDeviceB);
		await repos.devices.upsert(orderedDeviceA);
		await repos.sessionChecks.upsert(makeSessionCheck(orderedDeviceB.id, user.id, { id: 'check-export-b', timestamp: '2020-01-01T00:00:00.000Z' }));
		await repos.sessionChecks.upsert(makeSessionCheck(orderedDeviceA.id, user.id, { id: 'check-export-a', timestamp: '2020-01-01T00:00:00.000Z' }));
		const deviceRows = await fetchExportRows(repos, 'device', { siteId: site.id });
		expect(deviceRows.map((row) => row.id).slice(0, 2)).toEqual(['device-export-a', 'device-export-b']);
		const sessionRows = await fetchExportRows(repos, 'session_check', { siteId: site.id });
		expect(sessionRows.map((row) => row.id).slice(0, 2)).toEqual(['check-export-a', 'check-export-b']);
		for (let i = 0; i < 1001; i++) {
			const bundle = makeTestBundle(patient.id, user.id, device.id, check.id, { testDate: `2024-01-${String((i % 28) + 1).padStart(2, '0')}` });
			bundle.presentations = [{ testId: bundle.test.id, seq: 0, kind: 'stimulus', pointId: `P${i}`, xDeg: 0, yDeg: 0, xPx: null, yPx: null, contrast: 1, stimulusDiameterDeg: 0.43, windowMs: 1500, rgbRendered: null, onsetMs: 0, offsetMs: 200, framesShown: 1, frameIntervalMsMean: 16, frameIntervalMsMax: 16, responseMs: null, responseSource: null, isiMs: 500, passNumber: 1, classificationPass: 'screen1' }];
			bundle.pointResults = [{ testId: bundle.test.id, pointId: `P${i}`, classification: 'normal', confidence: 'normal', presentationsCount: 1 }];
			await repos.tests.insertBundle(bundle);
		}
		expect((await fetchExportRows(repos, 'test', { siteId: site.id })).length).toBe(1001);
		expect((await fetchExportRows(repos, 'presentation', { siteId: site.id })).length).toBe(1001);
		expect((await fetchExportRows(repos, 'point_result', { siteId: site.id })).length).toBe(1001);
		const dateRows = await fetchExportRows(repos, 'test', { siteId: site.id, from: '2024-01-02', to: '2024-01-02' });
		expect(dateRows.length).toBeGreaterThan(0);
		expect(dateRows.every((row) => String(row.testDate).startsWith('2024-01-02'))).toBe(true);

		const otherSite = makeSite();
		const otherUser = makeUser(otherSite.id);
		const otherDevice = makeDevice(otherSite.id);
		const otherCheck = makeSessionCheck(otherDevice.id, otherUser.id);
		const otherPatient = makePatient(otherSite.id);
		await repos.sites.create(otherSite);
		await repos.users.create(otherUser);
		await repos.devices.upsert(otherDevice);
		await repos.sessionChecks.upsert(otherCheck);
		await repos.patients.upsert(otherPatient);
		await repos.tests.insertBundle(makeTestBundle(otherPatient.id, otherUser.id, otherDevice.id, otherCheck.id, { testDate: '2023-01-01' }));
		expect(await fetchExportRows(repos, 'test', { siteId: site.id })).toHaveLength(1001);
		expect(await fetchExportRows(repos, 'test', { siteId: otherSite.id, from: '2023-01-01', to: '2023-01-01' })).toHaveLength(1);
	});
});
