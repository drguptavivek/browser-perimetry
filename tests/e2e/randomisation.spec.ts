import { expect, test } from '@playwright/test';
import { testid, tid } from './selectors';
import type { PresentationRecord } from '../../src/lib/psychophysics/types';

/**
 * Statistical properties of the main-test trial schedule, read back from several full simulated runs'
 * window.__perimetry.presentations (tests/README.md). Mirrors the equivalent unit-level check in
 * src/lib/psychophysics/scheduler.test.ts, but exercised through the real route/canvas/runner wiring
 * instead of calling the runner directly, and aggregated across RUNS full tests so the false-positive/
 * false-negative rate assertions (single-run sample size is too small for a stable +/-2 point check) have
 * enough trials to be stable rather than flaky.
 */
const RUNS = 3; // each fast-mode run takes about 2 minutes

// Quadrant from the presentation's own coordinates (avoids importing engine modules, whose JSON config
// imports need Vite; Playwright loads spec files with plain Node).
const quadrantOf = (x: number, y: number): string => (y > 0 ? 'U' : 'L') + (x < 0 ? 'L' : 'R');

async function runOneSimTest(page: import('@playwright/test').Page, uhidSuffix: string): Promise<PresentationRecord[]> {
	await page.goto('/');
	if (page.url().includes('/login')) throw new Error(`session lost before run ${uhidSuffix}: landed on ${page.url()}`);
	await page.locator(tid(testid.homeRegister)).click();
	await page.locator(tid(testid.patientUhid)).fill(`E2E-RAND-${uhidSuffix}`);
	await page.locator(tid(testid.patientName)).fill('E2E Randomisation Patient');
	await page.locator(tid(testid.patientAge)).fill('45');
	await page.locator(tid(testid.patientSex)).selectOption('male');
	await page.locator(tid(testid.patientDate)).fill(new Date().toISOString().slice(0, 10));
	await page.locator(tid(testid.patientSave)).click();

	await page.locator(tid(testid.startTestOD)).click();
	await page.waitForURL(/\/test\//);
	const url = new URL(page.url());
	url.searchParams.set('sim', '1');
	url.searchParams.set('fast', '1');
	await page.goto(url.pathname + url.search);
	await expect(page.locator(tid(testid.testCanvas))).toBeVisible({ timeout: 30_000 });
	await expect(page.locator(tid(testid.resultTier))).toBeVisible({ timeout: 240_000 });

	return page.evaluate(() => (window as unknown as { __perimetry: { presentations: PresentationRecord[] } }).__perimetry.presentations);
}

test('main-test schedule respects the quadrant, fixation-gap, and catch-trial-rate rules', async ({ page }) => {
	test.setTimeout(RUNS * 300_000);
	await page.goto('/login');
	await page.locator(tid(testid.loginUsername)).fill('tech');
	await page.locator(tid(testid.loginPassword)).fill('tech123');
	await page.locator(tid(testid.loginSubmit)).click();
	await page.waitForURL('/'); // let the login finish (cookie + stored session) before the first run

	const allRuns: PresentationRecord[][] = [];
	for (let i = 0; i < RUNS; i++) {
		allRuns.push(await runOneSimTest(page, `${Date.now()}-${i}`));
	}

	let stimulusCount = 0;
	let fpCount = 0;
	let fnCount = 0;
	let nonFixationCount = 0;
	const gaps: number[] = [];

	for (const presentations of allRuns) {
		let lastStimulusQuadrant: string | null = null;
		let sinceFixationCheck = 0;
		let sawFixationCheck = false;

		for (const p of presentations) {
			if (!['stimulus', 'fixation_check', 'fp_catch', 'fn_check'].includes(p.kind)) continue;

			if (p.kind === 'fixation_check') {
				if (sawFixationCheck) gaps.push(sinceFixationCheck);
				sawFixationCheck = true;
				sinceFixationCheck = 0;
				continue;
			}

			sinceFixationCheck++;
			nonFixationCount++;
			if (p.kind === 'fp_catch') fpCount++;
			if (p.kind === 'fn_check') fnCount++;

			if (p.kind === 'stimulus') {
				stimulusCount++;
				const quadrant = quadrantOf(p.xDeg, p.yDeg);
				if (quadrant === lastStimulusQuadrant) {
					// Pass 1 is fully constrained (docs/protocol.md §5.5); only the adaptive pass-2 tail can
					// legitimately run out of distinct quadrants to offer.
					expect(p.passNumber, `unexpected same-quadrant repeat in pass ${p.passNumber} at seq ${p.seq}`).toBe(2);
				}
				lastStimulusQuadrant = quadrant;
			}
		}
	}

	expect(stimulusCount).toBeGreaterThan(0);

	// Fixation checks every 5th-8th trial (docs/protocol.md §5.6) — deterministic per gap, not a rate,
	// so every recorded gap across every run must fall in range.
	expect(gaps.length).toBeGreaterThan(0);
	expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
	expect(Math.max(...gaps)).toBeLessThanOrEqual(8);

	// 15% blank (FP) catches and 12% false-negative checks among non-fixation-check trials, within ~3 standard errors,
	// aggregated across RUNS full tests for a stable estimate (rates from src/lib/config/protocol.json).
	const fpFraction = fpCount / nonFixationCount;
	const fnFraction = fnCount / nonFixationCount;
	// Three runs give ~260 non-fixation trials; the standard error of a 15 % rate at that size is ~2.2 points,
	// so the end-to-end check uses +/- 7 points (~3 standard errors; 4 points failed by chance in ~7 % of runs). The +/- 2 point check lives in scheduler.test.ts over 60 runs.
	expect(fpFraction, `fp fraction ${fpFraction} (${fpCount}/${nonFixationCount})`).toBeGreaterThan(0.08);
	expect(fpFraction, `fp fraction ${fpFraction} (${fpCount}/${nonFixationCount})`).toBeLessThan(0.22);
	// 12 % false-negative checks (config 1.3.0), standard error ~2 points, so +/- 6.
	expect(fnFraction, `fn fraction ${fnFraction} (${fnCount}/${nonFixationCount})`).toBeGreaterThan(0.06);
	expect(fnFraction, `fn fraction ${fnFraction} (${fnCount}/${nonFixationCount})`).toBeLessThan(0.18);
});
