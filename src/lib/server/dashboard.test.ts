import { describe, expect, it } from 'vitest';
import { createMemoryDb } from '../db/client';
import { getRepos } from '../db';
import { buildDashboardSummary } from './dashboard';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from './test-support/fixtures';
import type { PresentationRow } from '../domain';

function stimulus(testId: string, seq: number, onsetMs: number, offsetMs: number, frameIntervalMsMax: number): PresentationRow {
	return {
		testId,
		seq,
		kind: 'stimulus',
		pointId: 'P01',
		xDeg: 0,
		yDeg: 0,
		xPx: null,
		yPx: null,
		contrast: 1,
		rgbRendered: null,
		onsetMs,
		offsetMs,
		framesShown: 12,
		frameIntervalMsMean: frameIntervalMsMax,
		frameIntervalMsMax,
		stimulusDiameterDeg: 0.43,
		windowMs: 1500,
		responseMs: 300,
		responseSource: 'key',
		isiMs: 800,
		passNumber: 1,
		classificationPass: 'screen1'
	};
}

describe('buildDashboardSummary', () => {
	it('aggregates volume, tier distribution, reliability, device-check failures, C_f, and frame timing on fixed data', async () => {
		const repos = getRepos(createMemoryDb());
		const site = makeSite();
		await repos.sites.create(site);
		const tech = makeUser(site.id, 'technician');
		await repos.users.create(tech);
		const device = makeDevice(site.id);
		await repos.devices.upsert(device);
		const patient = makePatient(site.id);
		await repos.patients.upsert(patient);

		// On-target check: everything passes, gamma readings agree.
		const goodCheck = makeSessionCheck(device.id, tech.id, { gamma1: 1.0, gamma2: 1.0, darkStepsOk: true, angleOk: true, ambientOk: true });
		// Failing check: gammas disagree by 50% (> the 15% heuristic threshold) and dark steps failed.
		const badCheck = makeSessionCheck(device.id, tech.id, { gamma1: 1.0, gamma2: 1.5, darkStepsOk: false, angleOk: true, ambientOk: true });
		await repos.sessionChecks.upsert(goodCheck);
		await repos.sessionChecks.upsert(badCheck);

		const greenBundle = makeTestBundle(patient.id, tech.id, device.id, goodCheck.id, {
			testDate: '2024-01-01',
			tier: 'GREEN',
			reliable: true,
			cF: 0.5
		});
		greenBundle.presentations = [stimulus(greenBundle.test.id, 0, 0, 200, 16.7)]; // exactly on time
		await repos.tests.insertBundle(greenBundle);

		const redBundle = makeTestBundle(patient.id, tech.id, device.id, badCheck.id, {
			testDate: '2024-01-02',
			tier: 'RED',
			reliable: false,
			cF: 2.0
		});
		redBundle.presentations = [stimulus(redBundle.test.id, 0, 0, 250, 20)]; // 50ms late -> outside the 17ms tolerance
		await repos.tests.insertBundle(redBundle);

		const summary = await buildDashboardSummary(repos, { siteId: site.id });

		expect(summary.testCount).toBe(2);
		expect(summary.truncated).toBe(false);
		expect(summary.testVolumeBySiteAndDay).toEqual([
			{ siteId: site.id, date: '2024-01-01', count: 1 },
			{ siteId: site.id, date: '2024-01-02', count: 1 }
		]);
		expect(summary.tierDistribution).toEqual({ RED: 1, AMBER: 0, GREEN: 1, RETEST: 0 });
		expect(summary.reliableFraction).toBe(0.5);

		expect(summary.deviceCheckFailureRate).toEqual({
			total: 2,
			gammaRejectedFraction: 0.5,
			darkStepsFailedFraction: 0.5,
			angleFailedFraction: 0,
			ambientFailedFraction: 0
		});

		expect(summary.cfByDevice).toHaveLength(1);
		expect(summary.cfByDevice[0].deviceId).toBe(device.id);
		expect(summary.cfByDevice[0].n).toBe(2);
		expect(summary.cfByDevice[0].meanCf).toBeCloseTo(1, 5); // geometric mean of 0.5 and 2.0
		expect(summary.cfByDevice[0].medianCf).toBeCloseTo(1.25, 5);

		expect(summary.frameTimingByDevice).toHaveLength(1);
		expect(summary.frameTimingByDevice[0].n).toBe(2);
		expect(summary.frameTimingByDevice[0].onTimeFraction).toBeCloseTo(0.5, 5);
		expect(summary.frameTimingByDevice[0].meanFrameIntervalMsMax).toBeCloseTo(18.35, 5);
	});
});
