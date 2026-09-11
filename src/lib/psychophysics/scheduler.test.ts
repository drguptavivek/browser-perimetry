import { describe, expect, it } from 'vitest';
import { gridForEye } from './grid';
import { createRng } from './rng';
import { orderWithQuadrantConstraint } from './scheduler';
import { simulateTest } from './simulation/harness';
import { FIELDS } from './fixtures/fields';
import { DEFAULT_CONFIG } from './config';

describe('randomisation', () => {
	it('never repeats a quadrant consecutively, over many seeds', () => {
		const pts = gridForEye('OD');
		for (let seed = 1; seed <= 200; seed++) {
			const order = orderWithQuadrantConstraint(pts, createRng(seed));
			expect(order).toHaveLength(54);
			expect(new Set(order.map((p) => p.id)).size).toBe(54);
			for (let i = 1; i < order.length; i++) expect(order[i].quadrant).not.toBe(order[i - 1].quadrant);
		}
	});
	it('orders differ between seeds', () => {
		const pts = gridForEye('OD');
		const a = orderWithQuadrantConstraint(pts, createRng(1)).map((p) => p.id).join();
		const b = orderWithQuadrantConstraint(pts, createRng(2)).map((p) => p.id).join();
		expect(a).not.toBe(b);
	});

	it('in a full run, consecutive stimulus trials are in different quadrants and reliability trials hit their rates', () => {
		let fp = 0, fn = 0, fl = 0, stim = 0, nonFl = 0, eligibleNonFl = 0;
		const gaps: number[] = [];
		for (let seed = 1; seed <= 60; seed++) {
			const run = simulateTest({ field: FIELDS.normal, seed });
			const pts = new Map(gridForEye('OD', DEFAULT_CONFIG.grid, { central: true }).map((p) => [p.id, p]));
			let lastQ: string | null = null;
			let violations = 0;
			let sinceFl = 0;
			let sawFl = false;
			const eligible = new Set<string>();
			const contradicted = new Set<string>();
			for (const p of run.runner.presentations) {
				if (!['stimulus', 'fixation_check', 'fp_catch', 'fn_check'].includes(p.kind)) continue;
				if (p.kind !== 'fixation_check' && eligible.size) eligibleNonFl++;
				if (p.kind === 'stimulus' && p.pointId) {
					if (p.responseMs === null || p.classificationPass === 'cmax') { contradicted.add(p.pointId); eligible.delete(p.pointId); }
					else if (!contradicted.has(p.pointId) && p.contrast! * 10 ** DEFAULT_CONFIG.protocol.reliability_trials.fn_check_increment_log <= DEFAULT_CONFIG.protocol.c_max_device + 1e-9) eligible.add(p.pointId);
				}
				if (p.kind === 'stimulus') {
					const q = pts.get(p.pointId!)!.quadrant;
					if (q === lastQ) {
						violations++;
						expect(p.passNumber).toBe(2); // pass 1 is strictly constrained; only the adaptive tail can run out of quadrants
					}
					lastQ = q;
					stim++;
				}
				if (p.kind === 'fixation_check') {
					fl++;
					if (sawFl) gaps.push(sinceFl);
					sawFl = true;
					sinceFl = 0;
				} else {
					sinceFl++;
					nonFl++;
					if (p.kind === 'fp_catch') fp++;
					if (p.kind === 'fn_check') fn++;
				}
			}
			// The rule can only be broken when a single quadrant remains in the adaptive pass-2 queue.
			expect(violations).toBeLessThanOrEqual(8);
		}
		expect(stim).toBeGreaterThan(0);
		// Blank draws use all non-fixation trials. FN draws require a previously seen location with
		// full headroom and no contradictory miss; unavailable opportunities must not enter its denominator.
		const rates = DEFAULT_CONFIG.protocol.reliability_trials;
		expect(rates.fp_catch_rate).toBe(0.15); // raised from the original 0.08 (decision log, docs/protocol.md section 8)
		expect(rates.fn_check_rate).toBe(0.12); // raised from 0.06 in config 1.3.0
		expect(Math.abs(fp / nonFl - rates.fp_catch_rate)).toBeLessThan(0.02);
		expect(eligibleNonFl).toBeGreaterThan(0);
		expect(Math.abs(fn / eligibleNonFl - rates.fn_check_rate)).toBeLessThan(0.02);
		// Fixation checks every 5th to 8th trial.
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
		expect(Math.max(...gaps)).toBeLessThanOrEqual(8);
		expect(fl / (fl + nonFl)).toBeGreaterThan(1 / 9);
		expect(fl / (fl + nonFl)).toBeLessThan(1 / 5);
	});
});
