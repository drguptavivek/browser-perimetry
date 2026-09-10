import { describe, expect, it } from 'vitest';
import { cMaxForBackground, decode8, encode, encode8, estimateGamma, gammaFromMatch, stimulusLinear } from './luminance';

describe('gamma estimation', () => {
	it('recovers the panel gamma from a brightness match', () => {
		for (const gamma of [1.8, 2.2, 2.6]) {
			const grey50 = Math.pow(0.5, 1 / gamma);
			const grey25 = Math.pow(0.25, 1 / gamma);
			expect(gammaFromMatch(grey50, 0.5)).toBeCloseTo(gamma, 6);
			const est = estimateGamma(grey50, grey25);
			expect(est.gammaUsed).toBeCloseTo(gamma, 6);
			expect(est.rejection).toBeNull();
		}
	});
	it('rejects out-of-range and inconsistent estimates', () => {
		expect(estimateGamma(Math.pow(0.5, 1 / 1.2), Math.pow(0.25, 1 / 1.2)).rejection).toBe('out_of_range');
		expect(estimateGamma(Math.pow(0.5, 1 / 3.0), Math.pow(0.25, 1 / 3.0)).rejection).toBe('out_of_range');
		expect(estimateGamma(Math.pow(0.5, 1 / 1.8), Math.pow(0.25, 1 / 2.3)).rejection).toBe('inconsistent');
		expect(estimateGamma(Math.pow(0.5, 1 / 2.0), Math.pow(0.25, 1 / 2.25)).rejection).toBeNull();
		expect(estimateGamma(0, 0.5).rejection).toBe('out_of_range');
	});
});

describe('gamma application', () => {
	it('encodes linear fractions so the panel shows them correctly', () => {
		expect(encode(0.1, 2.2)).toBeCloseTo(Math.pow(0.1, 1 / 2.2), 9);
		expect(encode8(1, 2.2)).toBe(255);
		expect(encode8(0, 2.2)).toBe(0);
		expect(decode8(encode8(0.1, 2.2), 2.2)).toBeCloseTo(0.1, 2);
	});
	it('background 10 % and C_max = 9 map to max white', () => {
		expect(cMaxForBackground(0.1)).toBeCloseTo(9, 9);
		expect(stimulusLinear(9)).toBeCloseTo(1, 9);
		expect(stimulusLinear(0)).toBeCloseTo(0.1, 9);
		expect(stimulusLinear(1)).toBeCloseTo(0.2, 9);
	});
	it('dark steps 2..10 % are distinct 8-bit values at gamma 2.2', () => {
		const vals = [0.02, 0.04, 0.06, 0.08, 0.1].map((l) => encode8(l, 2.2));
		expect(new Set(vals).size).toBe(5);
		expect(vals[4]).toBeGreaterThan(vals[0]);
	});
});
