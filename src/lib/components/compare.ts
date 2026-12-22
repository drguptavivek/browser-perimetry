/**
 * Point-wise comparison between two tests of the same eye, used by the /reports/compare screen
 * and ChangeMap.svelte. Pure function so it is unit-testable without a DOM.
 */
import type { PointClassification, PointResult } from '#lib/psychophysics/types.js';

export type PointDiffKind = 'improved' | 'same' | 'worse' | 'new_absolute';

export interface PointDiff {
	pointId: string;
	before: PointClassification;
	after: PointClassification;
	kind: PointDiffKind;
}

/** Severity ordering used to decide improved vs. worse. `untested` has no defined severity. */
const SEVERITY: Record<Exclude<PointClassification, 'untested'>, number> = {
	normal: 0,
	relative: 1,
	absolute: 2
};

/**
 * Diff two point-result sets by pointId. A point missing from either side, or classified
 * `untested` on either side, has no reliable before/after comparison and is reported as `same`.
 * Becoming `absolute` from anything else is always `new_absolute`, even if the point also moved
 * more than one severity step. Result is sorted by pointId for stable rendering.
 */
export function diffPoints(before: readonly PointResult[], after: readonly PointResult[]): PointDiff[] {
	const beforeById = new Map(before.map((p) => [p.pointId, p.classification]));
	const afterById = new Map(after.map((p) => [p.pointId, p.classification]));
	const ids = new Set([...beforeById.keys(), ...afterById.keys()]);

	const diffs: PointDiff[] = [];
	for (const pointId of ids) {
		const b = beforeById.get(pointId) ?? 'untested';
		const a = afterById.get(pointId) ?? 'untested';
		diffs.push({ pointId, before: b, after: a, kind: kindOf(b, a) });
	}
	return diffs.sort((x, y) => x.pointId.localeCompare(y.pointId));
}

function kindOf(before: PointClassification, after: PointClassification): PointDiffKind {
	if (before === 'untested' || after === 'untested') return 'same';
	if (after === 'absolute' && before !== 'absolute') return 'new_absolute';
	if (SEVERITY[after] < SEVERITY[before]) return 'improved';
	if (SEVERITY[after] > SEVERITY[before]) return 'worse';
	return 'same';
}

/** Tally of each diff kind, for the compare screen's summary line. */
export function summarizeDiffs(diffs: readonly PointDiff[]): Record<PointDiffKind, number> {
	const summary: Record<PointDiffKind, number> = { improved: 0, same: 0, worse: 0, new_absolute: 0 };
	for (const d of diffs) summary[d.kind]++;
	return summary;
}
