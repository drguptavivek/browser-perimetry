import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from './config';
import { cMaxForBackground, decode8, encode, encode8, estimateGamma, gammaFromMatch, realisableContrast, stimulusLinear } from './luminance';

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
	it('background 5 % and C_max = 19 map to max white (protocol 1.6.0)', () => {
		expect(DEFAULT_CONFIG.protocol.background_fraction).toBe(0.05);
		expect(cMaxForBackground(0.05)).toBeCloseTo(19, 9);
		expect(DEFAULT_CONFIG.protocol.c_max_device).toBe(cMaxForBackground());
		expect(stimulusLinear(19)).toBeCloseTo(1, 9);
		expect(stimulusLinear(0)).toBeCloseTo(0.05, 9);
		expect(stimulusLinear(1)).toBeCloseTo(0.1, 9);
	});
	it('dark steps 1..5 % are distinct 8-bit values at gamma 2.2', () => {
		const steps = DEFAULT_CONFIG.protocol.device_check.dark_step_linear;
		expect(steps).toEqual([0.01, 0.02, 0.03, 0.04, 0.05]);
		expect(Math.max(...steps)).toBeLessThanOrEqual(DEFAULT_CONFIG.protocol.background_fraction);
		const vals = steps.map((l) => encode8(l, 2.2));
		expect(new Set(vals).size).toBe(5);
		expect(vals[4]).toBeGreaterThan(vals[0]);
	});
	it('realisable contrast follows 8-bit rounding near the background and is exact enough above C = 0.5', () => {
		const bg = decode8(encode8(0.05, 2.2), 2.2);
		for (const c of [0.1, 0.15, 0.2, 0.3, 0.5, 1, 2, 4, 19]) {
			const r = realisableContrast(c, 2.2, 0.05);
			const code = encode8(stimulusLinear(c, 0.05), 2.2);
			expect(r).toBeCloseTo(decode8(code, 2.2) / bg - 1, 9);
			if (c >= 0.5) expect(Math.abs(Math.log10(r / c))).toBeLessThan(0.05);
		}
		expect(Math.abs(Math.log10(realisableContrast(0.1, 2.2, 0.05) / 0.1))).toBeLessThan(0.15);
		expect(realisableContrast(0.3, NaN, 0.05)).toBe(0.3);
	});
});
