import { defineConfig, devices } from '@playwright/test';

/**
 * E2E config. baseURL/webServer point at a production build (`node build`) rather than the dev server,
 * so timing assertions (timing.spec.ts) reflect real adapter-node + built-asset behaviour.
 * The `timing-headed` project is the only one that runs headed (real compositor/refresh timing is not
 * meaningful headless) and is scoped to timing.spec.ts alone via testMatch; the other three projects
 * exclude it via testIgnore so a plain `npx playwright test` never launches a headed browser in CI.
 */
const PORT = 3000;
const baseURL = `http://localhost:${PORT}`;

// Sim mode derives pixel density from `window.screen`. Playwright's desktop profiles report a 1920x1080
// screen around a 1280x720 window, which the grid does not fit, so report the screen as the window.
const desktop = (name: string) => ({ ...devices[name], screen: devices[name].viewport! });

export default defineConfig({
	testDir: './tests/e2e',
	timeout: 300_000, // a simulated session takes 1-2 minutes in fast mode, ~5 in real time
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	reporter: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL,
		trace: 'on-first-retry',
		screenshot: 'only-on-failure'
	},
	// Assumes the DB at DATABASE_URL has already been created/seeded (CI: `node scripts/seed.mjs`
	// before `npx playwright test`; see tests/README.md and .github/workflows/ci.yml).
	webServer: {
		command: 'node build',
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
		env: {
			DATABASE_URL: './data/e2e.db',
			PORT: String(PORT),
			ORIGIN: baseURL
		}
	},
	projects: [
		{ name: 'chromium', use: { ...desktop('Desktop Chrome') }, testIgnore: '**/timing.spec.ts' },
		{ name: 'firefox', use: { ...desktop('Desktop Firefox') }, testIgnore: '**/timing.spec.ts' },
		{ name: 'webkit', use: { ...desktop('Desktop Safari') }, testIgnore: '**/timing.spec.ts' },
		{ name: 'timing-headed', use: { ...desktop('Desktop Chrome'), headless: false }, testMatch: '**/timing.spec.ts' }
	]
});
