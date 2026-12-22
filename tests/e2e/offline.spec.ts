import { expect, test } from '@playwright/test';
import { testid, tid } from './selectors';

test.afterEach(async ({ page }, testInfo) => {
	if (testInfo.status === testInfo.expectedStatus) return;
	const queue = await page.evaluate(async () => {
		const request = indexedDB.open('perimetry');
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		try {
			const read = db.transaction('syncQueue').objectStore('syncQueue').getAll();
			return await new Promise((resolve, reject) => {
				read.onsuccess = () => resolve(read.result);
				read.onerror = () => reject(read.error);
			});
		} finally { db.close(); }
	}).catch(() => 'Queue unavailable');
	await testInfo.attach('sync-queue', { body: JSON.stringify(queue, null, 2), contentType: 'application/json' });
});

/**
 * Offline login, offline test capture, and sync (including sync idempotency). Chromium only: this
 * exercises the PWA's cached app shell + Dexie offline store (src/lib/offline/), a single representative
 * engine is enough — the behaviour under test is this app's own service-worker/IndexedDB logic, not
 * browser-engine differences.
 */
test('can log in, run a test, and sync while offline, without duplicating on a second sync', async ({ page, context }, testInfo) => {
	const uhid = `E2E-OFFLINE-${Date.now()}`;

	await test.step('log in online (caches credential for offline use)', async () => {
		await page.goto('/login');
		await page.locator(tid(testid.loginUsername)).fill('tech');
		await page.locator(tid(testid.loginPassword)).fill('tech123');
		await page.locator(tid(testid.loginSubmit)).click();
		await expect(page).toHaveURL('/');
	});

	await test.step('wait for the service worker to control the page and cache the shell', async () => {
		// The first load installs the worker but is not controlled by it; a second online load goes through
		// the worker and puts the HTML shell in its runtime cache. This mirrors real use: the app is opened
		// more than once before a connection drops.
		// Registration is quick but activation + claim can lag under load; a reload after registration always
		// yields a controlled page.
		await page.waitForFunction(async () => (await navigator.serviceWorker?.getRegistrations())?.length > 0, null, { timeout: 60_000 });
		await page.reload();
		await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 60_000 });
		await page.reload();
		await expect(page).toHaveURL('/');
		await expect.poll(() => page.evaluate(async () => (await caches.match(location.href))?.status)).toBe(200);
	});

	await test.step('go offline; the stored session keeps the operator signed in, and a fresh offline login also works', async () => {
		await context.setOffline(true);
		await page.reload();
		await expect(page.locator(tid(testid.homeRegister))).toBeVisible({ timeout: 30_000 });
		// Sign out and back in while offline: the cached argon2id hash must accept the password with no server.
		await page.getByRole('button', { name: /log out/i }).click();
		await expect(page).toHaveURL(/\/login/);
		await page.locator(tid(testid.loginUsername)).fill('tech');
		await page.locator(tid(testid.loginPassword)).fill('tech123');
		await page.locator(tid(testid.loginSubmit)).click();
		await expect(page).toHaveURL('/');
	});

	let patientId = '';
	await test.step('register a patient and run a simulated test while offline', async () => {
		await page.locator(tid(testid.homeRegister)).click();
		await page.locator(tid(testid.patientUhid)).fill(uhid);
		await page.locator(tid(testid.patientName)).fill('E2E Offline Patient');
		await page.locator(tid(testid.patientAge)).fill('50');
		await page.locator(tid(testid.patientSex)).selectOption('male');
		await page.locator(tid(testid.patientDate)).fill(new Date().toISOString().slice(0, 10));
		await page.locator(tid(testid.patientSave)).click();
		await page.waitForURL(/\/patients\//);

		await page.locator(tid(testid.startTestOD)).click();
		await page.waitForURL(/\/test\//);
		const url = new URL(page.url());
		patientId = url.pathname.split('/').filter(Boolean).pop()!;
		url.searchParams.set('sim', '1');
		url.searchParams.set('fast', '1');
		await page.goto(url.pathname + url.search);
		await expect(page.locator(tid(testid.testCanvas))).toBeVisible({ timeout: 30_000 });
		await expect(page.locator(tid(testid.resultTier))).toBeVisible({ timeout: 120_000 });
	});

	await test.step('unsynced count reflects the offline test', async () => {
		await page.goto('/');
		// The layout renders the store's initial 0 before the Dexie count resolves; retry rather than read once.
		await expect(page.locator(tid(testid.unsyncedCount))).toHaveText(/^[1-9]\d*$/, { timeout: 30_000 });
	});

	await test.step('go online and sync', async () => {
		await context.setOffline(false);
		await page.locator(tid(testid.syncNow)).click();
		await expect(page.locator(tid(testid.unsyncedCount))).toHaveText('0', { timeout: 30_000 });
	});

	await test.step('a second sync does not duplicate the test', async () => {
		const beforeResp = await page.request.get(`/api/tests?patientId=${encodeURIComponent(patientId)}`);
		const before = (await beforeResp.json()) as unknown[];
		expect(before).toHaveLength(1);

		await page.locator(tid(testid.syncNow)).click();
		await expect(page.locator(tid(testid.unsyncedCount))).toHaveText('0', { timeout: 30_000 });

		const afterResp = await page.request.get(`/api/tests?patientId=${encodeURIComponent(patientId)}`);
		const after = (await afterResp.json()) as unknown[];
		expect(after).toHaveLength(1);
	});
});
