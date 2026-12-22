import { expect, test } from '@playwright/test';
import { testid, tid } from './selectors';

/**
 * Full happy-path smoke test: log in, register a patient, run a simulated OD test to completion, and
 * confirm the report and compare routes render. Runs on all three browser projects (playwright.config.ts).
 * See tests/README.md for the `?sim=1` contract this depends on (simulated observer + auto-completed
 * device check) and for the seeded `tech`/`tech123` account this logs in as.
 */
test('technician can register a patient, run a simulated OD test, and open its report', async ({ page }, testInfo) => {
	const uhid = `E2E-${testInfo.project.name}-${Date.now()}`;

	await test.step('log in', async () => {
		await page.goto('/login');
		await page.locator(tid(testid.loginUsername)).fill('tech');
		await page.locator(tid(testid.loginPassword)).fill('tech123');
		await page.locator(tid(testid.loginSubmit)).click();
		await expect(page).toHaveURL('/');
	});

	await test.step('register patient', async () => {
		await page.locator(tid(testid.homeRegister)).click();
		await page.locator(tid(testid.patientUhid)).fill(uhid);
		await page.locator(tid(testid.patientName)).fill('E2E Test Patient');
		await page.locator(tid(testid.patientAge)).fill('58');
		await page.locator(tid(testid.patientSex)).selectOption('female');
		await page.locator(tid(testid.patientDate)).fill(new Date().toISOString().slice(0, 10));
		await page.locator(tid(testid.patientSave)).click();
		// Wait for the patient page to commit before touching its controls (Firefox fixture race, see tests/README.md).
		await page.waitForURL(/\/patients\//);
	});

	let patientId = '';
	await test.step('start OD test in simulated-observer mode', async () => {
		await page.locator(tid(testid.startTestOD)).click();
		await page.waitForURL(/\/test\//);
		const url = new URL(page.url());
		patientId = url.pathname.split('/').filter(Boolean).pop()!;
		url.searchParams.set('sim', '1');
		url.searchParams.set('fast', '1');
		// Sim setup navigates to step=run during mount, before Firefox's load event can finish.
		await page.goto(url.pathname + url.search, { waitUntil: 'commit' });
		// Sim mode auto-completes device check (tests/README.md); go straight to waiting for the canvas
		// and then the result, rather than interacting with any check-* control.
		await expect(page.locator(tid(testid.testCanvas))).toBeVisible({ timeout: 30_000 });
	});

	await test.step('wait for result', async () => {
		await expect(page.locator(tid(testid.resultTier))).toBeVisible({ timeout: 120_000 });
		await expect(page.locator(tid(testid.resultTier))).toContainText(/RED|AMBER|GREEN|RETEST/);
	});

	let testId = '';
	await test.step('report page renders', async () => {
		// The bundle is pushed by the background sync after the result screen appears; wait for it.
		let tests: { id: string }[] = [];
		await expect
			.poll(
				async () => {
					const resp = await page.request.get(`/api/tests?patientId=${encodeURIComponent(patientId)}`);
					if (!resp.ok()) return 0;
					tests = (await resp.json()) as { id: string }[];
					return tests.length;
				},
				{ timeout: 60_000, message: 'test bundle synced to the server' }
			)
			.toBeGreaterThan(0);
		testId = tests[0].id;
		const reportResp = await page.goto(`/reports/${testId}`);
		expect(reportResp?.ok()).toBeTruthy();
	});

	await test.step('compare page loads', async () => {
		// Only one test exists for this eye at this point; compare a test against itself to confirm the
		// route renders without error (a meaningful two-test comparison needs a second OD test).
		const compareResp = await page.goto(`/reports/compare?a=${testId}&b=${testId}`);
		expect(compareResp?.ok()).toBeTruthy();
	});
});
