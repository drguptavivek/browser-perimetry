import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from './config';
import { demoContrast, hillDelta, hillSlope, planScreeningLevels, raiseContrast, screeningContrast } from './screening';
import { gridForEye } from './grid';

const C_MAX = DEFAULT_CONFIG.protocol.c_max_device;
const FN_INC = DEFAULT_CONFIG.protocol.reliability_trials.fn_check_increment_log;

describe('screening level', () => {
	it('hill of vision (config 1.1.0): 0.25 log fovea-to-parafovea step, 0.033 log/deg under 50, +0.005 per completed decade above 50', () => {
		expect(hillSlope(30)).toBeCloseTo(0.033, 9);
		expect(hillSlope(55)).toBeCloseTo(0.033, 9);
		expect(hillSlope(60)).toBeCloseTo(0.038, 9);
		expect(hillSlope(75)).toBeCloseTo(0.043, 9);
		expect(hillDelta(0, 30)).toBeCloseTo(0, 9); // the fovea itself: no offset
		expect(hillDelta(10, 30)).toBeCloseTo(0.25 + 0.33, 9);
	});

	it('log C_screen = log C_f + delta(e) + 0.6, clamped to [0.1, C_max = 19] (protocol 1.6.0, 5 % background)', () => {
		expect(C_MAX).toBe(19);
		const { contrast, raw } = screeningContrast(0.2, 10, 40);
		expect(Math.log10(raw)).toBeCloseTo(Math.log10(0.2) + 0.25 + 0.33 + 0.6, 9);
		expect(contrast).toBeCloseTo(raw, 9);
		expect(screeningContrast(0.1, 0, 40).contrast).toBeCloseTo(0.1 * Math.pow(10, 0.6), 9);
		expect(screeningContrast(0.01, 0, 40).contrast).toBeCloseTo(0.1, 9); // low clamp
		expect(screeningContrast(2, 27, 40).contrast).toBe(C_MAX); // high clamp
	});

	it('flags range_limited when more than 10 points hit C_max', () => {
		const pts = gridForEye('OD');
		expect(planScreeningLevels(pts, 0.1, 40).rangeLimited).toBe(false);
		expect(planScreeningLevels(pts, 0.1, 40).clampedHighCount).toBe(0);
		// With the doubled ceiling a healthy 72-year-old with an ordinary anchor no longer reaches the device limit anywhere;
		// a raised anchor (0.25, the fallback value) reaches it at two outer points only.
		expect(planScreeningLevels(pts, 0.15, 72).clampedHighCount).toBe(0);
		expect(planScreeningLevels(pts, 0.25, 72).clampedHighCount).toBeLessThanOrEqual(2);
		expect(planScreeningLevels(pts, 0.25, 72).rangeLimited).toBe(false);
		const limited = planScreeningLevels(pts, 0.7, 40);
		expect(limited.clampedHighCount).toBeGreaterThan(10);
		expect(limited.rangeLimited).toBe(true);
	});

	it('demonstration contrast is age-scaled: 1.0 log above the expected threshold at 16 degrees for a normal fovea, never below 4 or above C_max', () => {
		const d = DEFAULT_CONFIG.protocol.demo;
		expect(d.contrast_min).toBe(4);
		expect(Math.log10(demoContrast(45))).toBeCloseTo(Math.log10(0.15) + 0.25 + 0.033 * 16 + 1.0, 9); // about 9.0
		expect(demoContrast(45)).toBeGreaterThan(8.9);
		expect(demoContrast(70)).toBeGreaterThan(demoContrast(45)); // about 13
		expect(demoContrast(80)).toBeGreaterThan(demoContrast(70)); // about 15.6
		expect(demoContrast(80)).toBeLessThanOrEqual(C_MAX);
		expect(demoContrast(20)).toBeGreaterThanOrEqual(d.contrast_min);
	});

	it('false-negative check contrast is +0.3 log (protocol 1.6.0), clamped to C_max', () => {
		expect(FN_INC).toBe(0.3);
		expect(Math.log10(raiseContrast(0.5, FN_INC))).toBeCloseTo(Math.log10(0.5) + 0.3, 9);
		expect(raiseContrast(15, FN_INC)).toBe(C_MAX);
	});
});
