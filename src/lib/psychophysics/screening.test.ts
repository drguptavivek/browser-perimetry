import { describe, expect, it } from 'vitest';
import { hillDelta, hillSlope, planScreeningLevels, raiseContrast, screeningContrast } from './screening';
import { gridForEye } from './grid';

describe('screening level', () => {
	it('hill of vision slope is 0.06 log/deg under 50, +0.005 per completed decade above 50', () => {
		expect(hillSlope(30)).toBeCloseTo(0.06, 9);
		expect(hillSlope(55)).toBeCloseTo(0.06, 9);
		expect(hillSlope(60)).toBeCloseTo(0.065, 9);
		expect(hillSlope(75)).toBeCloseTo(0.07, 9);
		expect(hillDelta(10, 30)).toBeCloseTo(0.6, 9);
	});

	it('log C_screen = log C_f + delta(e) + 0.6, clamped to [0.1, 9]', () => {
		const { contrast, raw } = screeningContrast(0.2, 10, 40);
		expect(Math.log10(raw)).toBeCloseTo(Math.log10(0.2) + 0.6 + 0.6, 9);
		expect(contrast).toBeCloseTo(raw, 9);
		expect(screeningContrast(0.1, 0, 40).contrast).toBeCloseTo(0.1 * Math.pow(10, 0.6), 9);
		expect(screeningContrast(0.01, 0, 40).contrast).toBeCloseTo(0.1, 9); // low clamp
		expect(screeningContrast(2, 27, 40).contrast).toBe(9); // high clamp
	});

	it('flags range_limited when more than 10 points hit C_max', () => {
		const pts = gridForEye('OD');
		expect(planScreeningLevels(pts, 0.1, 40).rangeLimited).toBe(false);
		expect(planScreeningLevels(pts, 0.1, 40).clampedHighCount).toBe(10); // (+-21,+-9), (+-9,+-21), (-27,+-3): 10 points, one short of range_limited
		const limited = planScreeningLevels(pts, 0.5, 40);
		expect(limited.clampedHighCount).toBeGreaterThan(10);
		expect(limited.rangeLimited).toBe(true);
	});

	it('false-negative check contrast is +0.6 log, clamped to C_max', () => {
		expect(Math.log10(raiseContrast(0.5, 0.6))).toBeCloseTo(Math.log10(0.5) + 0.6, 9);
		expect(raiseContrast(5, 0.6)).toBe(9);
	});
});
