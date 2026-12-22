import { afterAll, describe, expect, it, vi } from 'vitest';
import { closeDb } from './client';
import { getRepos, type AppRepos } from './index';
import { getPgContext } from './client.pg';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from '../server/test-support/fixtures';
import { fetchExportRows } from '../server/exports/rows';

const url = process.env.DATABASE_URL ?? '';
const enabled = url.startsWith('postgres://') || url.startsWith('postgresql://');
const repos = enabled ? getRepos() : null;

async function fixture(app: AppRepos) {
	const site = makeSite();
	const user = makeUser(site.id);
	const device = makeDevice(site.id);
	const check = makeSessionCheck(device.id, user.id);
	const patient = makePatient(site.id);
	await app.sites.create(site);
	await app.users.create(user);
	await app.devices.upsert(device);
	await app.sessionChecks.upsert(check);
	await app.patients.upsert(patient);
	return { site, user, device, check, patient };
}

describe.skipIf(!enabled)('PostgreSQL repositories', () => {
	afterAll(async () => {
		if (enabled) await closeDb();
	});

	it('supports the complete repository contract and exports more than 1000 tests', async () => {
		if (!repos) throw new Error('PostgreSQL test context was not created');
		const { site, user, device, check, patient } = await fixture(repos);
		const orderedDeviceA = makeDevice(site.id, { id: `device-export-a-${site.id}`, createdAt: '2020-01-01T00:00:00.000Z', lastSeen: '2020-01-01T00:00:00.000Z' });
		const orderedDeviceB = makeDevice(site.id, { id: `device-export-b-${site.id}`, createdAt: '2020-01-01T00:00:00.000Z', lastSeen: '2020-01-01T00:00:00.000Z' });
		await repos.devices.upsert(orderedDeviceB);
		await repos.devices.upsert(orderedDeviceA);
		await repos.sessionChecks.upsert(makeSessionCheck(orderedDeviceB.id, user.id, { id: `check-export-b-${site.id}`, timestamp: '2020-01-01T00:00:00.000Z' }));
		await repos.sessionChecks.upsert(makeSessionCheck(orderedDeviceA.id, user.id, { id: `check-export-a-${site.id}`, timestamp: '2020-01-01T00:00:00.000Z' }));
		expect((await fetchExportRows(repos, 'device', { siteId: site.id })).map((row) => row.id).slice(0, 2)).toEqual([orderedDeviceA.id, orderedDeviceB.id]);
		expect((await fetchExportRows(repos, 'session_check', { siteId: site.id })).map((row) => row.id).slice(0, 2)).toEqual([`check-export-a-${site.id}`, `check-export-b-${site.id}`]);

		const exportIds: string[] = [];
		for (let i = 0; i < 1001; i++) {
			const bundle = makeTestBundle(patient.id, user.id, device.id, check.id, { testDate: `2024-01-${String((i % 28) + 1).padStart(2, '0')}` });
			bundle.presentations = [{ testId: bundle.test.id, seq: 0, kind: 'stimulus', pointId: `P${i}`, xDeg: 0, yDeg: 0, xPx: null, yPx: null, contrast: 1, stimulusDiameterDeg: 0.43, windowMs: 1500, rgbRendered: null, onsetMs: 0, offsetMs: 200, framesShown: 1, frameIntervalMsMean: 16, frameIntervalMsMax: 16, responseMs: null, responseSource: null, isiMs: 500, passNumber: 1, classificationPass: 'screen1' }];
			bundle.pointResults = [{ testId: bundle.test.id, pointId: `P${i}`, classification: 'normal', confidence: 'normal', presentationsCount: 1 }];
			exportIds.push(bundle.test.id);
			await repos.tests.insertBundle(bundle);
		}
		expect(await repos.tests.exportList({ siteId: site.id })).toHaveLength(1001);
		expect(await repos.tests.list({ siteId: site.id })).toHaveLength(100);
		const exportedPresentations = await repos.tests.presentationsForTestIds(exportIds);
		const exportedPointResults = await repos.tests.pointResultsForTestIds(exportIds);
		expect(exportedPresentations).toHaveLength(1001);
		expect(exportedPointResults).toHaveLength(1001);
		expect(exportedPresentations[0].testId).toBe(exportIds[0]);
		expect(exportedPointResults[0].testId).toBe(exportIds[0]);
		expect((await fetchExportRows(repos, 'test', { siteId: site.id, from: '2024-01-05', to: '2024-01-05' })).length).toBeGreaterThan(0);
		expect((await fetchExportRows(repos, 'presentation', { siteId: site.id })).length).toBe(1001);
		expect((await fetchExportRows(repos, 'point_result', { siteId: site.id })).length).toBe(1001);
	});

	it('writes a 20,000-row presentation bundle atomically', async () => {
		if (!repos) throw new Error('PostgreSQL test context was not created');
		const { site, user, device, check, patient } = await fixture(repos);
		const base = makeTestBundle(patient.id, user.id, device.id, check.id);
		base.presentations = Array.from({ length: 20_000 }, (_, seq) => ({
			testId: base.test.id,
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
		await repos.tests.insertBundle(base);
		expect((await repos.tests.bundle(base.test.id))?.presentations).toHaveLength(20_000);

		const failed = makeTestBundle(patient.id, user.id, device.id, check.id);
		failed.presentations = Array.from({ length: 501 }, (_, seq) => ({ ...base.presentations[0], testId: failed.test.id, seq: seq === 500 ? 0 : seq }));
		await expect(repos.tests.insertBundle(failed)).rejects.toThrow();
		expect(await repos.tests.byId(failed.test.id)).toBeNull();
	});

	it('supports sessions, configs, sync logs, and reprocessed result writes', async () => {
		if (!repos) throw new Error('PostgreSQL test context was not created');
		const { site, user, patient } = await fixture(repos);
		expect(await repos.sites.byId(site.id)).toMatchObject({ id: site.id });
		expect(await repos.sites.byCode(site.code)).toMatchObject({ id: site.id });
		expect(await repos.users.byId(user.id)).toMatchObject({ id: user.id, active: true });
		expect(await repos.users.byUsername(user.username)).toMatchObject({ id: user.id });
		const oidcSubject = `oidc-${user.id}`;
		await repos.users.update(user.id, { active: false, role: 'supervisor', oidcSubject });
		expect(await repos.users.byOidcSubject(oidcSubject)).toMatchObject({ id: user.id });
		expect(await repos.users.revokedSince(null)).toContain(user.id);
		const otherSite = makeSite();
		await repos.sites.create(otherSite);
		await expect(repos.patients.upsert({ ...patient, siteId: otherSite.id })).rejects.toThrow('another site or UHID');
		const collision = makePatient(site.id, { uhid: patient.uhid });
		expect(await repos.patients.upsert(collision)).toEqual({ conflict: true, serverId: patient.id });
		expect(await repos.patients.search(site.id, 'tEsT pAtIeNt')).toHaveLength(1);
		const session = await repos.sessions.create(user.id, 1);
		expect((await repos.sessions.userForSession(session.id))?.id).toBe(user.id);
		await repos.sessions.destroy(session.id);
		expect(await repos.sessions.userForSession(session.id)).toBeNull();
		const expired = await repos.sessions.create(user.id, -1);
		expect(await repos.sessions.purgeExpired()).toBeGreaterThanOrEqual(1);
		expect(await repos.sessions.userForSession(expired.id)).toBeNull();
		const configId = `cfg-${user.id}`;
		const secondConfigId = `cfg-2-${user.id}`;
		await repos.siteConfigs.propose({ id: configId, siteId: site.id, version: '1.0.0', kind: 'hill_of_vision', payload: { slope: 0.1 }, createdAt: new Date().toISOString() });
		expect((await repos.siteConfigs.byId(configId))?.payload).toEqual({ slope: 0.1 });
		expect((await repos.siteConfigs.approve(configId, user.id, new Date().toISOString()))?.status).toBe('approved');
		await repos.siteConfigs.propose({ id: secondConfigId, siteId: site.id, version: '2.0.0', kind: 'hill_of_vision', payload: { slope: 0.2 }, createdAt: new Date().toISOString() });
		expect((await repos.siteConfigs.approve(secondConfigId, user.id, new Date().toISOString()))?.status).toBe('approved');
		expect((await repos.siteConfigs.byId(configId))?.status).toBe('retired');
		expect(await repos.siteConfigs.list(site.id)).toHaveLength(2);
		await repos.syncLog.append([{ id: `log-${user.id}`, deviceId: (await repos.devices.list(site.id))[0].id, entity: 'patient', entityId: user.id, pushedAt: new Date().toISOString(), serverReceivedAt: new Date().toISOString(), conflict: false }]);
		expect(await repos.syncLog.list({ deviceId: (await repos.devices.list(site.id))[0].id })).toHaveLength(1);
		const test = makeTestBundle(patient.id, user.id, (await repos.devices.list(site.id))[0].id, (await repos.sessionChecks.list({ siteId: site.id }))[0].id, { nearCorrection: true, priority: true, displayGeometry: { projection: 'stationary-eye-ray-plane-v1', calibrationId: 'cal', displayLabel: 'test', calibratedAt: new Date().toISOString(), referenceLengthMm: 150, pxPerMm: 10, cssWidth: 1920, cssHeight: 1080, dpr: 1, boundsPx: { left: 0, top: 0, right: 1920, bottom: 1080 }, eyeProjectionPx: { x: 0, y: 0 }, fixationPx: { x: 960, y: 540 }, gazeYawDeg: 0, grossDrawable: true } });
		await repos.tests.insertBundle(test);
		expect(await repos.tests.byId(test.test.id)).toMatchObject({ nearCorrection: true, priority: true, displayGeometry: { calibrationId: 'cal' } });
		await repos.tests.setPriority(test.test.id, false);
		expect((await repos.tests.byId(test.test.id))?.priority).toBe(false);
		await repos.tests.saveReprocessed({ id: `rp-${user.id}`, testId: test.test.id, configVersion: '1.0.0', tier: 'GREEN', reliable: true, pointResults: [], createdAt: new Date().toISOString() });
	});

	it('handles an idle pool error without poisoning subsequent repository queries', async () => {
		if (!repos) throw new Error('PostgreSQL test context was not created');
		const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		getPgContext(url).pool.emit('error', Object.assign(new Error('simulated idle failure'), { code: 'ECONNRESET' }));
		expect(await repos.sites.list()).toEqual(expect.any(Array));
		expect(log).toHaveBeenCalledWith('PostgreSQL idle connection failed', { code: 'ECONNRESET' });
		log.mockRestore();
	});
});
