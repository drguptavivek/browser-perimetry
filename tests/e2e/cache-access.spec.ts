import { expect, test } from '@playwright/test';
import { makePatient, makeTestBundle } from '../../src/lib/server/test-support/fixtures';

test('a signed-in operator cannot open a cached report from another site', async ({ page }) => {
	await page.goto('/login');
	await page.getByTestId('login-username').fill('tech');
	await page.getByTestId('login-password').fill('tech123');
	await page.getByTestId('login-submit').click();
	await expect(page).toHaveURL('/');
	const patient = makePatient('foreign-site', { name: 'Foreign site patient' });
	const bundle = makeTestBundle(patient.id, 'foreign-user', 'foreign-device', 'foreign-check', { syncStatus: 'synced' });
	await page.evaluate(async ({ patient, test }) => {
		const open = indexedDB.open('perimetry');
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			open.onsuccess = () => resolve(open.result);
			open.onerror = () => reject(open.error);
		});
		try {
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(['patients', 'tests'], 'readwrite');
				tx.objectStore('patients').put(patient);
				tx.objectStore('tests').put(test);
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} finally { db.close(); }
	}, { patient, test: bundle.test });
	await page.goto(`/reports/${bundle.test.id}`);
	await expect(page.locator('.message-banner.error')).toBeVisible();
	await expect(page.getByTestId('report-root')).toHaveCount(0);
	await expect(page.getByText(patient.name, { exact: true })).toHaveCount(0);
});
