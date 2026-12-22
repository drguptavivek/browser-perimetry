import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type ConfigBundle } from './config';
import { createStaircase, staircaseContrast, staircaseResult, staircaseStep } from './staircase';

const A = DEFAULT_CONFIG.protocol.anchor;
const L2 = Math.log10(2);
const lv = (k: number) => L2 - 0.15 * k; // fine lattice below the start contrast: k = 2 -> 1.0, 4 -> 0.5, 6 -> 0.25, 5 -> 0.355

function run(responses: boolean[], cfg: ConfigBundle = DEFAULT_CONFIG) {
	let s = createStaircase(cfg);
	const shown: number[] = [];
	for (const seen of responses) {
		if (s.done) break;
		shown.push(Math.log10(staircaseContrast(s)));
		s = staircaseStep(s, seen, cfg);
	}
	return { s, shown };
}

describe('foveal staircase (protocol 1.6.0 bracket estimator)', () => {
	it('config: two warm-ups, bracket confirmed twice, at most 24 presentations', () => {
		expect(A.estimator).toBe('bracket');
		expect(A.warmup_presentations).toBe(2);
		expect(A.bracket_confirmations).toBe(2);
		expect(A.max_presentations).toBe(24);
	});

	it('warm-up at C = 2 twice, coarse descent to the first miss, then fine steps until a level is seen twice one step above a level missed twice', () => {
		// seen, seen (warm-up) | 1.0 seen | 0.5 seen | 0.25 miss | 0.355 seen | 0.25 miss (x2) | 0.355 seen (x2) -> bracket
		const { s, shown } = run([true, true, true, true, false, true, false, true]);
		expect(shown.slice(0, 2)).toEqual([L2, L2]);
		expect(shown[2]).toBeCloseTo(lv(2), 9);
		expect(shown[3]).toBeCloseTo(lv(4), 9);
		expect(shown[4]).toBeCloseTo(lv(6), 9); // first miss: fine steps from here
		expect(shown[5]).toBeCloseTo(lv(5), 9);
		expect(shown[6]).toBeCloseTo(lv(6), 9);
		expect(shown[7]).toBeCloseTo(lv(5), 9);
		expect(s.done).toBe(true);
		expect(s.bracket).toEqual({ lower: expect.closeTo(lv(6), 9), upper: expect.closeTo(lv(5), 9) });
		const r = staircaseResult(s);
		expect(r.status).toBe('ok');
		expect(r.presentations).toBe(8);
		expect(Math.log10(r.cF)).toBeCloseTo((lv(5) + lv(6)) / 2, 9);
	});

	it('a single lapse (miss at a level normally seen) delays the bracket but does not move it', () => {
		// ... 0.25 miss | 0.355 MISS (lapse) | 0.5 seen (now seen twice, but 0.3 above the missed level) | 0.355 seen | 0.25 miss (x2) | 0.355 seen (x2)
		const { s } = run([true, true, true, true, false, false, true, true, false, true]);
		expect(s.done).toBe(true);
		expect(staircaseResult(s).presentations).toBe(10);
		expect(Math.log10(staircaseResult(s).cF)).toBeCloseTo((lv(5) + lv(6)) / 2, 9);
	});

	it('a single stray press (seen at a level normally missed) does not move it either', () => {
		// ... 0.25 miss | 0.355 seen | 0.25 SEEN (stray) | 0.178 miss | 0.25 miss (x2) | 0.355 seen (x2)
		const { s } = run([true, true, true, true, false, true, true, false, false, true]);
		expect(s.done).toBe(true);
		expect(Math.log10(staircaseResult(s).cF)).toBeCloseTo((lv(5) + lv(6)) / 2, 9);
	});

	it('a miss on the first presentation is re-presented, not counted', () => {
		const { s, shown } = run([false, true, true, true, true, false, true, false, true]);
		expect(shown.slice(0, 3)).toEqual([L2, L2, L2]);
		expect(shown[3]).toBeCloseTo(lv(2), 9);
		expect(s.tallies.find((t) => Math.abs(t.logC - L2) < 1e-9)).toBeUndefined(); // warm-up responses are not tallied
		const r = staircaseResult(s);
		expect(r.status).toBe('ok');
		expect(r.cF).toBeLessThan(1);
	});

	it('two warm-up misses mean the start contrast is genuinely unseen: the staircase ascends and reports high', () => {
		// miss, miss at 2.0 | 2.82 miss | 3.98 seen | 2.82 miss (x2) | 3.98 seen (x2) -> bracket around 3.35
		const { s, shown } = run([false, false, false, true, false, true]);
		expect(shown[2]).toBeCloseTo(L2 + 0.15, 9);
		expect(shown[3]).toBeCloseTo(L2 + 0.3, 9);
		const r = staircaseResult(s);
		expect(r.status).toBe('high');
		expect(Math.log10(r.cF)).toBeCloseTo(L2 + 0.225, 9);
	});

	it('records the presented (quantised) contrast, so C_f is computed from what was shown', () => {
		let s = createStaircase();
		const presented = (nominal: number) => nominal + Math.log10(1.05); // pretend the panel shows 5 % more
		for (const seen of [true, true, true, true, false, true, false, true]) s = staircaseStep(s, seen, DEFAULT_CONFIG, presented(s.logC));
		expect(s.done).toBe(true);
		expect(Math.log10(staircaseResult(s).cF)).toBeCloseTo((lv(5) + lv(6)) / 2 + Math.log10(1.05), 9);
	});

	it('never exceeds the device maximum; missed twice at the ceiling -> high with C_f = C_max', () => {
		const { s, shown } = run(new Array(A.max_presentations).fill(false));
		expect(Math.max(...shown)).toBeLessThanOrEqual(Math.log10(DEFAULT_CONFIG.protocol.c_max_device) + 1e-9);
		const r = staircaseResult(s);
		expect(r.status).toBe('high');
		expect(r.cF).toBe(DEFAULT_CONFIG.protocol.c_max_device);
		expect(r.presentations).toBeLessThan(A.max_presentations);
	});

	it('no bracket within max_presentations -> unreliable with the fallback C_f', () => {
		const cfg: ConfigBundle = { ...DEFAULT_CONFIG, protocol: { ...DEFAULT_CONFIG.protocol, anchor: { ...A, bracket_confirmations: 4, max_presentations: 8 } } };
		const { s } = run([true, true, true, true, false, true, false, true, false, true], cfg);
		expect(s.done).toBe(true);
		expect(staircaseResult(s, cfg)).toMatchObject({ status: 'unreliable', cF: A.fallback_c_f, presentations: 8 });
	});

	it('seen twice at the device minimum contrast -> floor with C_f = C_min', () => {
		const { s } = run(new Array(12).fill(true));
		const r = staircaseResult(s);
		expect(r.status).toBe('floor');
		expect(r.cF).toBeCloseTo(DEFAULT_CONFIG.protocol.c_min, 9);
		expect(r.presentations).toBe(8); // 2 warm-ups, 1.0, 0.5, 0.25, 0.126, 0.1, 0.1
	});
});
