import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { testid, tid } from './selectors';

/**
 * Screenshots every sample report produced by `src/lib/server/samples.test.ts` (samples/index.json) into
 * samples/png/ and writes samples/index.html, a grid of OD/OS report pairs per scenario. Run via
 * `npm run samples`; skipped when the index is missing.
 */
interface SampleIndex {
	name: string;
	field: string;
	persona: string;
	patientId: string;
	tests: { eye: string; id: string; tier: string }[];
}

test('renders every sample report to PNG and builds the gallery', async ({ page }) => {
	test.skip(!existsSync('samples/index.json'), 'run `npm run samples` first');
	test.setTimeout(900_000);
	const index = JSON.parse(readFileSync('samples/index.json', 'utf8')) as SampleIndex[];
	mkdirSync('samples/png', { recursive: true });
	await page.setViewportSize({ width: 1100, height: 1500 });
	await page.goto('/login');
	await page.locator(tid(testid.loginUsername)).fill('tech');
	await page.locator(tid(testid.loginPassword)).fill('tech123');
	await page.locator(tid(testid.loginSubmit)).click();
	await expect(page).toHaveURL('/');

	const cards: string[] = [];
	for (const sc of index) {
		const slug = sc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
		const cells: string[] = [];
		for (const t of sc.tests) {
			await page.goto(`/reports/${t.id}`);
			await page.locator('[data-testid="report-tier"]').waitFor({ timeout: 30_000 });
			await page.waitForTimeout(400);
			const file = `samples/png/${slug}-${t.eye}.png`;
			await page.screenshot({ path: file, fullPage: true });
			cells.push(`<figure><figcaption>${t.eye} · <span class="tier tier-${t.tier}">${t.tier}</span></figcaption><a href="png/${slug}-${t.eye}.png"><img loading="lazy" src="png/${slug}-${t.eye}.png" alt="${sc.name} ${t.eye}"></a><p><a href="json/${slug}-${t.eye}.json">JSON</a> · <a href="http://localhost:3000/reports/${t.id}">live report</a> · <a href="http://localhost:3000/api/reports/${t.id}.pdf">PDF</a></p></figure>`);
		}
		cards.push(`<section class="card"><h2>${sc.name}</h2><p class="meta">field <code>${sc.field}</code> · persona <code>${sc.persona}</code></p><div class="pair">${cells.join('')}</div></section>`);
	}
	const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sample reports</title>
<style>body{font-family:system-ui,sans-serif;margin:1.5rem;background:#f4f5f7;color:#12151a}h1{margin:0 0 .25rem}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(520px,1fr));gap:1.25rem}.card{background:#fff;border:1px solid #d9dee5;border-radius:8px;padding:.75rem 1rem}.card h2{margin:.25rem 0;font-size:1.1rem}.meta{margin:0 0 .5rem;color:#4a5261;font-size:.85rem}.pair{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}figure{margin:0}figcaption{font-weight:600;margin-bottom:.25rem}img{width:100%;border:1px solid #e3e7ec;border-radius:4px}.tier{padding:.05rem .4rem;border-radius:4px;color:#fff}.tier-RED{background:#b3261e}.tier-AMBER{background:#b8860b}.tier-GREEN{background:#2e7d32}.tier-RETEST{background:#5f6b7a}p{font-size:.85rem}</style></head>
<body><h1>Sample reports</h1><p class="meta">Simulated patients, one scenario per card, right and left eye with the same defect family (mirrored). Generated ${new Date().toISOString().slice(0, 16)} by <code>npm run samples</code>. Screening tool for triage, not a diagnostic perimeter.</p><div class="grid">${cards.join('')}</div></body></html>`;
	writeFileSync('samples/index.html', html);
	expect(cards.length).toBe(index.length);
});
