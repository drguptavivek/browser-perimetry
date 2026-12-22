import { expect, test } from '@playwright/test';
import { testid, tid } from './selectors';

test('switching language updates the open screen at once and survives a reload', async ({ page }) => {
	await page.goto('/login');
	await page.locator(tid(testid.loginUsername)).fill('tech');
	await page.locator(tid(testid.loginPassword)).fill('tech123');
	await page.locator(tid(testid.loginSubmit)).click();
	await expect(page).toHaveURL('/');

	const register = page.locator(tid(testid.homeRegister));
	await page.locator(tid('home-search')).fill('kept text');
	for (const [locale, text] of [['hi', 'नया मरीज़ पंजीकृत करें'], ['mr', 'नवीन रुग्णाची नोंदणी करा'], ['en', 'Register new patient'], ['hi', 'नया मरीज़ पंजीकृत करें']]) {
		await page.locator(tid('locale-switcher')).selectOption(locale);
		await expect(register).toHaveText(text);
		await expect(page.locator('html')).toHaveAttribute('lang', locale);
	}
	// The screen re-renders in place: nothing typed (or, on the test page, running) is lost.
	await expect(page.locator(tid('home-search'))).toHaveValue('kept text');
	await page.reload();
	await expect(register).toHaveText('नया मरीज़ पंजीकृत करें');
});
