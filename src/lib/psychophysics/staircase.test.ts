import { describe, expect, it } from 'vitest';
import { createStaircase, staircaseContrast, staircaseResult, staircaseStep } from './staircase';

function run(responses: boolean[]) {
	let s = createStaircase();
	const shown: number[] = [];
	for (const seen of responses) {
		if (s.done) break;
		shown.push(staircaseContrast(s));
		s = staircaseStep(s, seen);
	}
	return { s, shown };
}

describe('foveal staircase', () => {
	it('starts at C = 2, steps down 0.3 log until a miss, then up 0.15 until seen; C_f = mean of the two reversals', () => {
		const { s, shown } = run([true, true, true, false, false, true]);
		expect(shown[0]).toBeCloseTo(2.0, 9);
		expect(Math.log10(shown[1])).toBeCloseTo(Math.log10(2) - 0.3, 9);
		expect(Math.log10(shown[3])).toBeCloseTo(Math.log10(2) - 0.9, 9); // first miss here -> reversal 1
		expect(Math.log10(shown[4])).toBeCloseTo(Math.log10(2) - 0.75, 9); // step up 0.15
		expect(Math.log10(shown[5])).toBeCloseTo(Math.log10(2) - 0.6, 9); // seen -> reversal 2
		expect(s.done).toBe(true);
		const r = staircaseResult(s);
		expect(r.status).toBe('ok');
		expect(Math.log10(r.cF)).toBeCloseTo((Math.log10(2) - 0.9 + Math.log10(2) - 0.6) / 2, 9);
		expect(r.presentations).toBe(6);
	});

	it('marks C_f > 1.5 as high', () => {
		// miss immediately at 2.0, then seen at 2.0 * 10^0.15 -> mean log = log10(2)+0.075 -> 2.38
		const { s } = run([false, true]);
		const r = staircaseResult(s);
		expect(r.status).toBe('high');
		expect(r.cF).toBeGreaterThan(1.5);
	});

	it('does not exceed the device maximum while stepping up', () => {
		const { s, shown } = run([false, false, false, false, false, false, false, false, false, false, false, false, false, false]);
		expect(Math.max(...shown)).toBeLessThanOrEqual(9 + 1e-9);
		expect(staircaseResult(s).status).toBe('unreliable');
	});

	it('fails to converge after 14 presentations -> unreliable with fallback C_f = 0.25', () => {
		// Alternate responses around the floor so reversals never complete: miss everything then see everything.
		let s = createStaircase();
		const seq = [true, true, true, false, false, false, false, false, false, false, false, false, false, false];
		for (const seen of seq) s = staircaseStep(s, seen);
		expect(s.done).toBe(true);
		expect(staircaseResult(s)).toMatchObject({ status: 'unreliable', cF: 0.25, presentations: 14 });
	});

	it('seen at the device minimum contrast -> floor with C_f = C_min', () => {
		const { s } = run([true, true, true, true, true, true, true]);
		const r = staircaseResult(s);
		expect(r.status).toBe('floor');
		expect(r.cF).toBeCloseTo(0.1, 9);
	});
});
