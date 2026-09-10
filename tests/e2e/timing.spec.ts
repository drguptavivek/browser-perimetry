import { expect, test } from '@playwright/test';
import { testid, tid } from './selectors';
import type { PresentationRecord } from '../../src/lib/psychophysics/types';

/**
 * Frame-timing accuracy, under real (headed) rendering — not meaningful headless, since it measures
 * actual rAF/compositor behaviour (playwright.config.ts's `timing-headed` project, chromium only).
 * Opt-in only (`RUN_TIMING=1`): a 300-presentation run takes real wall-clock time and is not something
 * every CI run needs. Tagged `@timing` for `--grep`/`--grep-invert` filtering.
 */
test(
	'stimulus onset-to-offset duration is 200ms +/-17ms for at least 98% of presentations',
	{ tag: '@timing' },
	async ({ page }, testInfo) => {
		test.skip(process.env.RUN_TIMING !== '1', 'opt-in: set RUN_TIMING=1 to run this headed timing test');
		expect(testInfo.project.name).toBe('timing-headed');

		const uhid = `E2E-TIMING-${Date.now()}`;

		await page.goto('/login');
		await page.locator(tid(testid.loginUsername)).fill('tech');
		await page.locator(tid(testid.loginPassword)).fill('tech123');
		await page.locator(tid(testid.loginSubmit)).click();

		await page.locator(tid(testid.homeRegister)).click();
		await page.locator(tid(testid.patientUhid)).fill(uhid);
		await page.locator(tid(testid.patientName)).fill('E2E Timing Patient');
		await page.locator(tid(testid.patientAge)).fill('40');
		await page.locator(tid(testid.patientSex)).selectOption('male');
		await page.locator(tid(testid.patientDate)).fill(new Date().toISOString().slice(0, 10));
		await page.locator(tid(testid.patientSave)).click();

		await page.locator(tid(testid.startTestOD)).click();
		const url = new URL(page.url());
		url.searchParams.set('sim', '1');
		url.searchParams.set('presentations', '300');
		await page.goto(url.pathname + url.search);
		await expect(page.locator(tid(testid.testCanvas))).toBeVisible({ timeout: 30_000 });

		// tests/README.md's sim-mode contract: window.__perimetry.presentations mirrors
		// TestRunner.presentations and grows live during the run.
		await page.waitForFunction(
			() => (window as unknown as { __perimetry?: { presentations: unknown[] } }).__perimetry?.presentations?.length ?? 0 >= 300,
			null,
			{ timeout: 300_000 }
		);

		const presentations = await page.evaluate(
			() => (window as unknown as { __perimetry: { presentations: PresentationRecord[] } }).__perimetry.presentations
		);
		const stimulus = presentations.filter((p) => p.kind === 'stimulus');
		expect(stimulus.length).toBeGreaterThanOrEqual(300);

		const withinTolerance = stimulus.filter((p) => Math.abs(p.offsetMs - p.onsetMs - 200) <= 17);
		const fraction = withinTolerance.length / stimulus.length;
		expect(fraction, `${withinTolerance.length}/${stimulus.length} presentations within 200ms +/-17ms`).toBeGreaterThanOrEqual(0.98);
	}
);
