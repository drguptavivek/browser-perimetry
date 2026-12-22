import { expect, test, type Page } from '@playwright/test';
import { testid, tid } from './selectors';

const patient = {
	id: 'ui-sync-conflict', siteId: 'site-1', uhid: 'UI-SYNC-CONFLICT', name: 'Sync Conflict Patient', age: 46, sex: 'female',
	createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
};

async function login(page: Page): Promise<void> {
	await page.goto('/login');
	await page.locator(tid(testid.loginUsername)).fill('tech');
	await page.locator(tid(testid.loginPassword)).fill('tech123');
	await page.locator(tid(testid.loginSubmit)).click();
	await expect(page).toHaveURL('/');
}

async function putQueueRow(page: Page, status: 'pending' | 'conflict'): Promise<void> {
	await page.evaluate(async ({ status: nextStatus, record }) => {
		const request = indexedDB.open('perimetry');
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(['kv', 'patients', 'syncQueue'], 'readwrite');
			const sessionRequest = tx.objectStore('kv').get('authSession');
			sessionRequest.onsuccess = () => {
				const session = sessionRequest.result as { value?: { user?: { siteId?: string } } } | undefined;
				const scopedPatient = { ...record, siteId: session?.value?.user?.siteId ?? record.siteId };
				tx.objectStore('kv').put({ key: 'deviceId', value: 'ui-device' });
				tx.objectStore('patients').put(scopedPatient);
				tx.objectStore('syncQueue').add({ entity: 'patient', entityId: record.id, enqueuedAt: new Date().toISOString(), attempts: nextStatus === 'conflict' ? 1 : 0, lastError: nextStatus === 'conflict' ? 'duplicate UHID' : null, revision: 1, status: nextStatus, nextAttemptAt: null });
			};
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
		db.close();
	}, { status, record: patient });
}

function syncResponse(body: any, conflict = false): Record<string, unknown> {
	return {
		serverTimeUtc: new Date().toISOString(), clockOffsetMs: 0, configVersion: 'test', revokedUserIds: [],
		accepted: [
			...body.patients.map((row: { id: string }) => ({ entity: 'patient', entityId: row.id, conflict, status: conflict ? 'conflict' : 'accepted', serverId: row.id })),
			...body.sessionChecks.map((row: { id: string }) => ({ entity: 'session_check', entityId: row.id, conflict, status: conflict ? 'conflict' : 'accepted' })),
			...body.tests.map((row: { test: { id: string } }) => ({ entity: 'test', entityId: row.test.id, conflict, status: conflict ? 'conflict' : 'accepted' })),
			{ entity: 'device', entityId: body.deviceId, conflict: false, status: 'accepted' }
		]
	};
}

test.describe('sync conflict recovery', () => {
	test('shows a responsive conflict list and retries a selected record', async ({ page }, testInfo) => {
		await login(page);
		await putQueueRow(page, 'conflict');
		await page.route('**/api/sync', async (route) => {
			const body = JSON.parse(route.request().postData() ?? '{}');
			await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(syncResponse(body)) });
		});
		await page.reload();
		await expect(page.locator(tid(testid.syncConflictList))).toBeVisible();
		await expect(page.locator(tid(testid.syncConflict))).toContainText(patient.id);
		await page.screenshot({ path: testInfo.outputPath('sync-conflict-desktop.png'), fullPage: true });
		await page.setViewportSize({ width: 390, height: 844 });
		await expect(page.locator(tid(testid.syncConflictRetry))).toBeVisible();
		await page.screenshot({ path: testInfo.outputPath('sync-conflict-mobile.png'), fullPage: true });
		await page.locator(tid(testid.syncConflictRetry)).click();
		await expect(page.locator(tid(testid.syncConflictList))).toBeHidden();
	});

	test('redirects after 401 and clears auth-required state after a fresh login', async ({ page }) => {
		await login(page);
		await putQueueRow(page, 'pending');
		let rejected = true;
		await page.route('**/api/sync', async (route) => {
			if (rejected) {
				rejected = false;
				await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Unauthorized' }) });
				return;
			}
			const body = JSON.parse(route.request().postData() ?? '{}');
			await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(syncResponse(body)) });
		});
		await page.reload();
		await expect(page).toHaveURL(/\/login/);
		await page.locator(tid(testid.loginUsername)).fill('tech');
		await page.locator(tid(testid.loginPassword)).fill('tech123');
		await page.locator(tid(testid.loginSubmit)).click();
		await expect(page).toHaveURL('/');
		await expect(page.locator(tid(testid.syncError))).toBeHidden();
	});
});
