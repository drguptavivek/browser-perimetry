import { describe, expect, it } from 'vitest';
import { simulateBatch, simulateTest } from './harness';
import { FIELDS, randomNoiseField } from '../fixtures/fields';
import { createRng } from '../rng';
import { DEFAULT_CONFIG } from '../config';

const RUNS = 1000;

describe('simulation harness (1000 runs per fixture)', () => {
	it('honours the selected plain 24-2 protocol independently of the default custom supplement', () => {
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.protocol.central_supplement.enabled = false;
		const run = simulateTest({ field: FIELDS.normal, seed: 1, cfg });
		expect(run.result.gridVariant).toBe('24-2');
		expect(run.runner.opts.points).toHaveLength(52);
	});
	it('normal field: GREEN unless the reliability gate fires; never RED', () => {
		const s = simulateBatch({ field: FIELDS.normal }, RUNS);
		expect(s.tierCounts.RED).toBe(0);
		// AMBER in normals arises only from unreliable runs with two peripheral relative points (see docs/protocol.md, device range).
		expect(s.tierCounts.AMBER / RUNS).toBeLessThan(0.1);
		expect(s.tierCounts.GREEN / RUNS).toBeGreaterThan(0.8);
		expect(s.meanMainDurationMs).toBeLessThan(240_000);
		expect(s.meanDurationMs).toBeLessThan(300_000);
	});

	it('arcuate scotoma: RED in every run that passes the demonstration', () => {
		const s = simulateBatch({ field: FIELDS.arcuate }, RUNS);
		expect(s.tierCounts.RED / (RUNS - s.tierCounts.RETEST)).toBeGreaterThan(0.99);
		expect(s.tierCounts.RED / RUNS).toBeGreaterThan(0.8);
		expect(s.meanMainDurationMs).toBeLessThan(300_000);
	});

	it('nasal step: cluster detected -> RED', () => {
		const s = simulateBatch({ field: FIELDS.nasal_step }, RUNS);
		// Since 1.9.0 two absolute points alone are AMBER, so a step with one point seen by chance is no longer RED.
		expect(s.tierCounts.RED / RUNS).toBeGreaterThan(0.92);
		expect((s.tierCounts.RED + s.tierCounts.AMBER) / RUNS).toBeGreaterThan(0.97);
		expect(s.meanMainDurationMs).toBeLessThan(300_000);
	});

	it('hemianopia: RED, via the main test when the demo passes and via the gross field check when it fails', () => {
		const s = simulateBatch({ field: FIELDS.hemianopia }, RUNS);
		expect(s.tierCounts.GREEN + s.tierCounts.AMBER).toBe(0);
		expect(s.tierCounts.RED / RUNS).toBeGreaterThan(0.95);
		let viaGross = 0;
		for (let i = 0; i < 100; i++) {
			const r = simulateTest({ field: FIELDS.hemianopia, seed: 7000 + i });
			if (r.result.abortReason === 'demo_failed' && r.result.grossField === 'severe_loss') viaGross++;
		}
		expect(viaGross).toBeGreaterThan(50);
	});

	it('a non-responder who fails the demo is RETEST with no_signal, never RED', () => {
		for (let i = 0; i < 50; i++) {
			const r = simulateTest({ field: FIELDS.normal, seed: 8000 + i, observer: { lapseRate: 1, falsePositiveRate: 0 } });
			expect(r.result.abortReason).toBe('demo_failed');
			expect(r.result.grossField).toBe('no_signal');
			expect(r.result.tier).toBe('RETEST');
		}
	});

	it('a normal eye with very slow responses is almost never RED (late presses become misses in the main test)', () => {
		let red = 0;
		for (let i = 0; i < 100; i++) {
			// latencies around the 1.5 s window: the demo sometimes passes and late presses then count as misses
			const r = simulateTest({ field: FIELDS.normal, seed: 8100 + i, observer: { latencyMeanMs: 1700, latencySdMs: 150 } });
			if (r.result.tier === 'RED') red++;
			expect(r.result.tier).not.toBe('GREEN');
		}
		expect(red).toBeLessThanOrEqual(4);
	});

	it('generalised depression: absorbed by the foveal anchor -> GREEN with a raised C_f; the doubled ceiling (protocol 1.6.0) keeps most runs inside the device range', () => {
		const s = simulateBatch({ field: FIELDS.generalised_depression }, RUNS);
		expect(s.tierCounts.RED / RUNS).toBeLessThan(0.03);
		expect(s.tierCounts.GREEN / RUNS).toBeGreaterThan(0.7);
		expect(s.meanCf).toBeGreaterThan(0.3);
		// With C_max 19 a 0.5 log depression sits near the range_limited threshold (about 10 clamped outer points at
		// C_f 0.47), so only a minority of runs carry the flag; under C_max 9 nearly all of them did.
		let rangeLimited = 0;
		for (let i = 0; i < 100; i++) if (simulateTest({ field: FIELDS.generalised_depression, seed: 5000 + i }).result.rangeLimited) rangeLimited++;
		expect(rangeLimited).toBeLessThan(60);
	});

	it('random noise: rarely RED', () => {
		const s = simulateBatch({ field: randomNoiseField(createRng(7)) }, RUNS);
		expect(s.tierCounts.RED / RUNS).toBeLessThan(0.02);
		expect(s.meanMainDurationMs).toBeLessThan(240_000);
		expect(s.meanDurationMs).toBeLessThan(300_000);
	});

	it('mean main-test duration: healthy eye about 4.5 minutes, defect fields under 5; every run terminates', () => {
		// The prompt's target was 4 minutes for the main test. The owner's later choices add time: 15 % blanks (+12 s),
		// 12 % false-negative checks (+15 s) and the 10 central supplement points (+25 s). Measured mean for a
		// healthy eye is now ~4.3 min; see docs/simulation-report.md and the decision log.
		const normal = simulateBatch({ field: FIELDS.normal }, 300);
		expect(normal.meanMainDurationMs).toBeLessThan(270_000);
		for (const f of [FIELDS.arcuate, FIELDS.nasal_step]) {
			const s = simulateBatch({ field: f }, 300);
			expect(s.meanMainDurationMs).toBeLessThan(300_000);
			// 1.7.0: more arcuate fields pass the repeated demonstration and take the full test (mean 168 to 169 trials).
			expect(s.meanTrials).toBeLessThan(175);
		}
	});

	it('left eye and reduced 21.5 inch grid run to completion', () => {
		const os = simulateTest({ field: FIELDS.nasal_step, eye: 'OS', seed: 9 });
		expect(os.result.eye).toBe('OS');
		expect(os.result.tier).toBe('RED');
		expect(os.result.blindSpotXY.x).toBeLessThan(0);
		const small = simulateTest({ field: FIELDS.normal, seed: 9, screen: { diagonalIn: 21.5, cssWidth: 1920, cssHeight: 1080, dpr: 1 } });
		expect(small.result.gridVariant).toBe('24-2-custom-central-reduced');
		expect(small.result.omittedPoints).toHaveLength(8);
		expect(small.result.points).toHaveLength(54);
	});

	it('finds a displaced blind spot', () => {
		const r = simulateTest({ field: FIELDS.normal, seed: 11, blindSpotOffset: { x: 2, y: 0 } });
		expect(r.result.blindSpotStatus).toBe('mapped');
		expect(r.result.blindSpotXY.x).toBeGreaterThan(15.5);
	});
});
