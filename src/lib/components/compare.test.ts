import { describe, expect, it } from 'vitest';
import { diffPoints, summarizeDiffs } from './compare';
import type { PointResult } from '#lib/psychophysics/types.js';

function pr(pointId: string, classification: PointResult['classification']): PointResult {
	return { pointId, classification, confidence: 'normal', presentationsCount: 1 };
}

describe('diffPoints', () => {
	it('marks a point that dropped a severity step as improved', () => {
		const [d] = diffPoints([pr('P01', 'relative')], [pr('P01', 'normal')]);
		expect(d.kind).toBe('improved');
	});

	it('marks a point that gained a severity step (without becoming absolute) as worse', () => {
		const [d] = diffPoints([pr('P01', 'normal')], [pr('P01', 'relative')]);
		expect(d.kind).toBe('worse');
	});

	it('marks an unchanged point as same', () => {
		const [d] = diffPoints([pr('P01', 'normal')], [pr('P01', 'normal')]);
		expect(d.kind).toBe('same');
	});

	it('marks any transition into absolute as new_absolute, not worse', () => {
		expect(diffPoints([pr('P01', 'normal')], [pr('P01', 'absolute')])[0].kind).toBe('new_absolute');
		expect(diffPoints([pr('P01', 'relative')], [pr('P01', 'absolute')])[0].kind).toBe('new_absolute');
	});

	it('does not re-flag an already-absolute point as new_absolute', () => {
		const [d] = diffPoints([pr('P01', 'absolute')], [pr('P01', 'absolute')]);
		expect(d.kind).toBe('same');
	});

	it('treats a point untested on either side as same, not improved or worse', () => {
		expect(diffPoints([pr('P01', 'untested')], [pr('P01', 'absolute')])[0].kind).toBe('same');
		expect(diffPoints([pr('P01', 'absolute')], [pr('P01', 'untested')])[0].kind).toBe('same');
		expect(diffPoints([], [pr('P01', 'normal')])[0].kind).toBe('same');
	});

	it('sorts results by pointId', () => {
		const diffs = diffPoints([pr('P10', 'normal'), pr('P02', 'normal')], [pr('P10', 'normal'), pr('P02', 'normal')]);
		expect(diffs.map((d) => d.pointId)).toEqual(['P02', 'P10']);
	});
});

describe('summarizeDiffs', () => {
	it('tallies each kind, including zero counts', () => {
		const diffs = diffPoints(
			[pr('P01', 'relative'), pr('P02', 'normal'), pr('P03', 'normal')],
			[pr('P01', 'normal'), pr('P02', 'absolute'), pr('P03', 'normal')]
		);
		expect(summarizeDiffs(diffs)).toEqual({ improved: 1, same: 1, worse: 0, new_absolute: 1 });
	});
});
