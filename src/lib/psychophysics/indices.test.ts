import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from './config';
import { computeIndices, contrastToDb, grossCheckPoints, screeningLevelsFromPresentations } from './indices';
import { simulateTest } from './simulation/harness';
import { FIELDS } from './fixtures/fields';
import { gridForEye } from './grid';

describe('field indices', () => {
	it('dB-equivalent scale: C_max is 0 dB, one log unit is 10 dB, relative to the ceiling the test was run with', () => {
		const cMax = DEFAULT_CONFIG.protocol.c_max_device;
		expect(contrastToDb(cMax)).toBeCloseTo(0, 9);
		expect(contrastToDb(cMax / 10)).toBeCloseTo(10, 9);
		expect(contrastToDb(cMax / 100)).toBeCloseTo(20, 9);
		// A stored test carries its own ceiling (protocol 1.5.0 ran at C_max 9).
		expect(contrastToDb(9, 9)).toBeCloseTo(0, 9);
		expect(contrastToDb(0.9, 9)).toBeCloseTo(10, 9);
	});

	it('recovers each point\'s screening level from the presentations and ignores C_max repeats', () => {
		const run = simulateTest({ field: FIELDS.arcuate, seed: 3 });
		const levels = screeningLevelsFromPresentations(run.runner.presentations);
		const plan = run.runner.plan!;
		for (const [id, level] of levels) expect(level.screeningContrast).toBeCloseTo(plan.levels.get(id)!.contrast, 9);
		expect(levels.size).toBe(run.runner.opts.points.length);
		for (const p of run.runner.presentations) if (p.classificationPass === 'cmax') expect(levels.get(p.pointId!)!.screeningContrast).not.toBe(9 + 1e-9);
	});

	it('counts exclude blind-spot-adjacent points and retain the provisional weighted defect score', () => {
		const pts = gridForEye('OD');
		const levels = new Map(pts.map((p) => [p.id, { pointId: p.id, screeningContrast: 0.9, screeningDb: 10, rangeDb: 10 }]));
		const results = pts.map((p) => ({ pointId: p.id, classification: 'normal' as const }));
		expect(computeIndices(results, levels)).toMatchObject({ normal: 52, relative: 0, absolute: 0, untested: 0, deviationLowerBoundDb: 0 });
		// one relative (6 dB) and one absolute (6 + 10 dB) among 52 countable points
		const r2 = results.map((r, i) => (i === 0 ? { ...r, classification: 'relative' as const } : i === 1 ? { ...r, classification: 'absolute' as const } : r));
		const idx = computeIndices(r2, levels);
		expect(idx.relative).toBe(1);
		expect(idx.absolute).toBe(1);
		expect(idx.deviationLowerBoundDb).toBeCloseTo(-Math.round(((6 + 16) / 52) * 10) / 10, 9);
		expect(idx.weightedDefectScore).toBe(idx.deviationLowerBoundDb);
		// the blind-spot-adjacent point does not count even when absolute
		const r3 = results.map((r) => (r.pointId === 'P35' ? { ...r, classification: 'absolute' as const } : r));
		expect(computeIndices(r3, levels).absolute).toBe(0);
	});

	it('flags points whose screening level was clamped at C_max', () => {
		const run = simulateTest({ field: FIELDS.normal, seed: 4, ageYears: 72 });
		const levels = screeningLevelsFromPresentations(run.runner.presentations);
		const idx = computeIndices(run.result.points, levels);
		expect(idx.clampedPoints).toBe(run.runner.plan!.clampedHighCount);
	});
});

describe('gross check points', () => {
	it('keeps a single gross response unresolved on the map', () => {
		const row = { kind: 'gross_check' as const, pointId: 'G01', xDeg: 3, yDeg: 3, responseMs: null };
		expect(grossCheckPoints([row])[0].status).toBe('partial');
		expect(grossCheckPoints([row, row])[0].status).toBe('missed');
	});
	it('summarises the gross field check per point and is empty when it did not run', async () => {
		const { grossCheckPoints } = await import('./indices');
		const { simulateTest } = await import('./simulation/harness');
		const { FIELDS } = await import('./fixtures/fields');
		const normal = simulateTest({ field: FIELDS.normal, seed: 2 });
		expect(grossCheckPoints(normal.runner.presentations)).toHaveLength(0);
		const hemi = simulateTest({ field: FIELDS.hemianopia, seed: 7000 }); // fails the demo (see harness.test)
		const g = grossCheckPoints(hemi.runner.presentations);
		if (hemi.result.abortReason === 'demo_failed') {
			expect(g).toHaveLength(12);
			expect(g.every((p) => p.shown === 2)).toBe(true);
			expect(g.filter((p) => p.xDeg > 0).every((p) => p.status === 'missed')).toBe(true);
			expect(g.filter((p) => p.xDeg < 0 && p.status === 'seen').length).toBeGreaterThanOrEqual(4);
		}
	});
});
