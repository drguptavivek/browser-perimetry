import { expect, test } from '@playwright/test';
import { ulid } from 'ulid';
import { makePatient, makeSessionCheck, makeTestBundle } from '../../src/lib/server/test-support/fixtures';
import type { PresentationRow, SyncPushResponse } from '../../src/lib/domain';

test('a legal 20,000-presentation bundle survives the production HTTP and database limits', async ({ request, baseURL }) => {
	const login = await request.post('/api/auth/login', { data: { username: 'tech', password: 'tech123' }, headers: { origin: baseURL! } });
	expect(login.ok()).toBe(true);
	const { user } = await login.json();
	const deviceId = ulid();
	const patient = makePatient(user.siteId);
	const check = makeSessionCheck(deviceId, user.id);
	const bundle = makeTestBundle(patient.id, user.id, deviceId, check.id);
	bundle.presentations = Array.from({ length: 20_000 }, (_, seq): PresentationRow => ({
		testId: bundle.test.id, seq, kind: 'stimulus', pointId: 'P1', xDeg: 3, yDeg: 3,
		xPx: 100, yPx: 100, contrast: 4, stimulusDiameterDeg: 0.43, windowMs: 1500,
		rgbRendered: [180, 180, 180], onsetMs: seq * 2000, offsetMs: seq * 2000 + 200,
		framesShown: 12, frameIntervalMsMean: 16.67, frameIntervalMsMax: 16.7,
		responseMs: 400, responseSource: 'simulated', isiMs: 500, passNumber: 1, classificationPass: 'screen1'
	}));
	const response = await request.post('/api/sync', {
		headers: { origin: baseURL! },
		data: { deviceId, clientTimeUtc: new Date().toISOString(), patients: [patient], sessionChecks: [check], tests: [bundle] }
	});
	expect(response.status()).toBe(200);
	const body: SyncPushResponse = await response.json();
	expect(body.accepted.find((outcome) => outcome.entityId === bundle.test.id)?.status).toBe('accepted');
	const lookup = await request.get(`/api/patients?id=${patient.id}`);
	expect(await lookup.json()).toEqual([patient]);
	const stored = await request.get(`/api/tests/${bundle.test.id}`);
	expect(stored.ok()).toBe(true);
	const saved = await stored.json();
	expect(saved.presentations).toHaveLength(20_000);
	expect(saved.presentations[19_999].seq).toBe(19_999);
});

test('a fresh browser can search and open a patient registered on another device', async ({ request, page, baseURL }, testInfo) => {
	const login = await request.post('/api/auth/login', { data: { username: 'tech', password: 'tech123' }, headers: { origin: baseURL! } });
	const { user } = await login.json();
	const patient = makePatient(user.siteId, { name: `Remote ${ulid()}` });
	const push = await request.post('/api/sync', { headers: { origin: baseURL! }, data: {
		deviceId: ulid(), clientTimeUtc: new Date().toISOString(), patients: [patient], sessionChecks: [], tests: []
	} });
	expect(push.ok()).toBe(true);
	await page.goto('/login');
	await page.getByTestId('login-username').fill('tech');
	await page.getByTestId('login-password').fill('tech123');
	await page.getByTestId('login-submit').click();
	await expect(page.getByTestId('home-search')).toBeVisible();
	await page.getByTestId('home-search').fill(patient.uhid.toLowerCase());
	await page.getByTestId('home-search-submit').click();
	const result = page.getByTestId(`home-result-${patient.uhid}`);
	await expect(result).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('remote-search.png'), fullPage: true });
	await result.click();
	await expect(page).toHaveURL(new RegExp(`/patients/${patient.id}$`));
	await expect(page.getByTestId('start-test-OD')).toBeVisible();
	await expect(page.getByText(patient.name, { exact: true })).toBeVisible();
	const cached = await page.evaluate(async (id) => {
		const open = indexedDB.open('perimetry');
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			open.onsuccess = () => resolve(open.result);
			open.onerror = () => reject(open.error);
		});
		try {
			const request = db.transaction('patients').objectStore('patients').get(id);
			return await new Promise((resolve, reject) => {
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
		} finally { db.close(); }
	}, patient.id);
	expect(cached).toEqual(patient);
});
