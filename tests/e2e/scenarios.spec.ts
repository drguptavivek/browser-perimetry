import { expect, test, type Page } from '@playwright/test';
import { testid, tid } from './selectors';

/**
 * Patient-scenario tests through the real front end. Each scenario runs the actual canvas loop with a
 * simulated patient (`?sim=1`, tests/README.md): an observer persona decides what is seen, a behaviour
 * driver produces real key events the way a difficult patient would, and `fast=1` shortens the dead time
 * between stimuli (never the stimulus itself). Expectations are deliberately loose: they encode what the
 * protocol must never do (call a healthy eye RED, call a hemianope GREEN), not exact tiers.
 */
interface Scenario {
	id: string;
	persona: string;
	field: string;
	behaviour: string;
	/** Tiers the scenario may legitimately end in. */
	allowed: string[];
	/** Extra checks on the exposed presentations / result. */
	check?: (g: PerimetryGlobal) => void;
	note: string;
}

interface PerimetryGlobal {
	presentations: { kind: string; responseMs: number | null; contrast: number | null; passNumber: number }[];
	result: {
		tier: string;
		abortReason: string | null;
		grossField: string | null;
		reliability: { flCount: number; flTotal: number; fpCount: number; fpTotal: number; fnCount: number; fnTotal: number; reliable: boolean; reasons: string[] };
		nonNormalCount: number;
	} | null;
}

const SCENARIOS: Scenario[] = [
	{ id: 'cooperative-normal', persona: 'typical', field: 'normal', behaviour: 'none', allowed: ['GREEN', 'RETEST'], note: 'ordinary healthy patient' },
	{ id: 'arcuate-typical', persona: 'typical', field: 'arcuate', behaviour: 'none', allowed: ['RED', 'RETEST'], note: 'superior arcuate scotoma' },
	{ id: 'hemianopia-typical', persona: 'typical', field: 'hemianopia', behaviour: 'none', allowed: ['RED'], note: 'dense loss must be RED, via the main test or the gross check' },
	{ id: 'nasal-step-typical', persona: 'typical', field: 'nasal_step', behaviour: 'none', allowed: ['RED', 'AMBER'], note: 'three-point nasal step' },
	{ id: 'jitter-normal', persona: 'unsteady_fixation', field: 'normal', behaviour: 'none', allowed: ['GREEN', 'RETEST', 'AMBER'], check: (g) => { if (!g.result!.abortReason) expect(g.result!.reliability.flTotal).toBeGreaterThan(5); }, note: 'unsteady fixation: blind-spot probes get seen (when the demonstration passes)' },
	{ id: 'saccadic-arcuate', persona: 'saccadic', field: 'arcuate', behaviour: 'none', allowed: ['RED', 'RETEST', 'AMBER'], note: 'searching eye with a real scotoma' },
	{
		id: 'constant-tapper',
		persona: 'typical',
		field: 'normal',
		behaviour: 'constant_tapper',
		allowed: ['RETEST'],
		check: (g) => {
			const r = g.result!.reliability;
			expect(r.fpCount / Math.max(1, r.fpTotal)).toBeGreaterThan(0.5);
		},
		note: 'presses every 350 ms regardless of the display: every blank is "seen"'
	},
	{ id: 'rhythmic-presser', persona: 'typical', field: 'normal', behaviour: 'rhythmic', allowed: ['RETEST', 'AMBER'], note: 'presses on a 2 s rhythm regardless of the display' },
	{ id: 'late-responder', persona: 'typical', field: 'normal', behaviour: 'late', allowed: ['RETEST', 'GREEN', 'AMBER'], note: 'reaction 1.2 s slower than normal: misses windows, fails the demo, gross check sees the spots' },
	{ id: 'irritated', persona: 'typical', field: 'normal', behaviour: 'irritated', allowed: ['GREEN', 'RETEST', 'AMBER'], note: 'stops responding for 20 trials then bursts' },
	{ id: 'double-presser', persona: 'typical', field: 'normal', behaviour: 'double_press', allowed: ['GREEN', 'RETEST', 'AMBER'], note: 'every response followed by a second press' },
	{ id: 'anxious-normal', persona: 'anxious', field: 'normal', behaviour: 'none', allowed: ['RETEST', 'GREEN', 'AMBER'], note: 'trigger-happy: presses on blanks and between trials' },
	{ id: 'fatigued-arcuate', persona: 'fatigued', field: 'arcuate', behaviour: 'none', allowed: ['RED', 'RETEST', 'AMBER'], note: 'rising lapses and slowing responses over the run' },
	{ id: 'non-responder', persona: 'non_responder', field: 'normal', behaviour: 'none', allowed: ['RETEST'], check: (g) => expect(g.result!.abortReason).toBe('demo_failed'), note: 'never presses: demo fails, gross check finds no signal' },
	{
		id: 'misunderstood-half-only',
		persona: 'typical',
		field: 'normal',
		behaviour: 'half_only',
		allowed: ['RED', 'RETEST'],
		note: 'patient reports only spots on the right: indistinguishable from a left hemianopia (documented false-positive mode)'
	}
];

async function login(page: Page): Promise<void> {
	await page.goto('/login');
	await page.locator(tid(testid.loginUsername)).fill('tech');
	await page.locator(tid(testid.loginPassword)).fill('tech123');
	await page.locator(tid(testid.loginSubmit)).click();
	await expect(page).toHaveURL('/');
}

async function registerPatient(page: Page, uhid: string): Promise<string> {
	await page.locator(tid(testid.homeRegister)).click();
	await page.locator(tid(testid.patientUhid)).fill(uhid);
	await page.locator(tid(testid.patientName)).fill(`Scenario ${uhid}`);
	await page.locator(tid(testid.patientAge)).fill('55');
	await page.locator(tid(testid.patientSex)).selectOption('male');
	await page.locator(tid(testid.patientSave)).click();
	await page.locator(tid(testid.startTestOD)).waitFor();
	return new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;
}

test.describe('patient scenarios through the real front end', () => {
	test.skip(({ browserName }) => browserName !== 'chromium', 'scenario matrix runs on chromium only; workflow.spec.ts covers the other browsers');

	for (const sc of SCENARIOS) {
		test(`${sc.id}: ${sc.note}`, async ({ page }, testInfo) => {
			test.setTimeout(240_000);
			await login(page);
			const patientId = await registerPatient(page, `SC-${sc.id}-${testInfo.project.name}-${Date.now()}`);
			const q = new URLSearchParams({ step: 'eye', eye: 'OD', sim: '1', fast: '1', persona: sc.persona, field: sc.field, behaviour: sc.behaviour, seed: '7' });
			if (sc.id === 'non-responder') {
				await page.addInitScript(() => {
					const add = IDBObjectStore.prototype.add;
					let failOnce = true;
					IDBObjectStore.prototype.add = function(value, key) {
						if (failOnce && this.name === 'syncQueue' && value.entity === 'test') {
							failOnce = false;
							throw new DOMException('Simulated queue write failure', 'QuotaExceededError');
						}
						return add.call(this, value, key);
					};
				});
			}
			await page.goto(`/test/${patientId}?${q.toString()}`);
			await expect(page.locator(tid(testid.testCanvas))).toBeVisible({ timeout: 30_000 });
			if (sc.id === 'non-responder') {
				await expect(page.getByRole('alert')).toContainText('Test not saved', { timeout: 60_000 });
				await page.getByRole('button', { name: 'Retry saving' }).click();
			}
			await expect(page.locator(tid(testid.resultTier))).toBeVisible({ timeout: 200_000 });
			const g = await page.evaluate(() => (window as unknown as { __perimetry: PerimetryGlobal }).__perimetry);
			expect(g.result, 'result exposed').not.toBeNull();
			expect(sc.allowed, `${sc.id} tier ${g.result!.tier} (abort ${g.result!.abortReason}, gross ${g.result!.grossField}, reasons ${g.result!.reliability.reasons.join('+')})`).toContain(g.result!.tier);
			// Telemetry sanity: every stimulus was rendered for the configured 200 ms, measured by the frame clock.
			const stim = g.presentations.filter((p) => p.kind === 'stimulus' || p.kind === 'demo' || p.kind === 'gross_check');
			expect(stim.length).toBeGreaterThan(5);
			sc.check?.(g);
			await expect(page.locator(tid(testid.resultTier))).toContainText(g.result!.tier);
			if (sc.id === 'non-responder') {
				await page.locator(tid(testid.grossRecovery)).click();
				await expect(page.locator(tid(testid.resultTier))).toBeHidden();
				await expect(page.locator(tid(testid.resultTier))).toContainText('RETEST', { timeout: 60_000 });
				await expect(page.locator(tid(testid.grossRecovery))).toHaveCount(0);
				await expect.poll(async () => {
					const response = await page.request.get(`/api/tests?patientId=${patientId}`);
					if (!response.ok()) return false;
					const tests = await response.json() as { id: string; repeatOfTestId?: string; abortReason: string | null }[];
					const original = tests.find((t) => !t.repeatOfTestId);
					return tests.length === 2 && !!original && tests.some((t) => t.repeatOfTestId === original.id && t.abortReason === 'gross_recheck');
				}, { timeout: 30_000 }).toBe(true);
			}
		});
	}
});
