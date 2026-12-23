import { describe, expect, it } from 'vitest';
import { TIER_ACTION, actionSentence, assessReliability, assessTestReliability, assignTier, classifyGrossField, classifyPoint, computeResult, findClusters, reliabilityCounts } from './classification';
import { DEFAULT_CONFIG } from './config';
import { gridForEye } from './grid';
import type { EyePoint, PointClassification, PointResult, PresentationRecord } from './types';

const pts = gridForEye('OD');
const idAt = (x: number, y: number) => pts.find((p) => p.x === x && p.y === y)!.id;

function results(defects: Record<string, PointClassification>): PointResult[] {
	return pts.map((p) => ({ pointId: p.id, classification: defects[p.id] ?? 'normal', confidence: 'normal', presentationsCount: 1 }));
}

let seq = 0;
function rec(kind: PresentationRecord['kind'], pointId: string | null, seen: boolean, classificationPass: PresentationRecord['classificationPass'] = null): PresentationRecord {
	return {
		seq: seq++, kind, pointId, xDeg: 0, yDeg: 0, contrast: kind === 'fp_catch' ? null : 1, sizeDeg: 0.43, windowMs: 1500, isiMs: 1000, passNumber: 1, classificationPass,
		onsetMs: 0, offsetMs: 200, framesShown: 12, frameIntervalMeanMs: 16.7, frameIntervalMaxMs: 17, responseMs: seen ? 400 : null,
		responseSource: seen ? 'key' : null, xPx: null, yPx: null, rgbRendered: null
	};
}

describe('point classification from presentations', () => {
	it('seen at screening -> normal', () => expect(classifyPoint([rec('stimulus', 'P01', true, 'screen1')])).toBe('normal'));
	it('missed, missed, seen at C_max -> relative', () =>
		expect(classifyPoint([rec('stimulus', 'P01', false, 'screen1'), rec('stimulus', 'P01', false, 'screen2'), rec('stimulus', 'P01', true, 'cmax')])).toBe('relative'));
	it('missed at C_max -> absolute', () =>
		expect(classifyPoint([rec('stimulus', 'P01', false, 'screen1'), rec('stimulus', 'P01', false, 'screen2'), rec('stimulus', 'P01', false, 'cmax')])).toBe('absolute'));
	it('missed then seen on repeat -> normal', () =>
		expect(classifyPoint([rec('stimulus', 'P01', false, 'screen1'), rec('stimulus', 'P01', true, 'screen2')])).toBe('normal'));
	it('no presentations, or aborted before C_max -> untested', () => {
		expect(classifyPoint([])).toBe('untested');
		expect(classifyPoint([rec('stimulus', 'P01', false, 'screen1')])).toBe('untested');
	});
	it('fn checks do not affect classification', () =>
		expect(classifyPoint([rec('stimulus', 'P01', true, 'screen1'), rec('fn_check', 'P01', false)])).toBe('normal'));
});

describe('cluster detection', () => {
	it('three 8-connected defective points in one hemifield form a cluster', () => {
		const r = results({ [idAt(-27, -3)]: 'relative', [idAt(-21, -3)]: 'absolute', [idAt(-21, -9)]: 'relative' });
		const c = findClusters(r, pts);
		expect(c).toHaveLength(1);
		expect(c[0].hemifield).toBe('lower');
		expect(c[0].pointIds).toHaveLength(3);
	});
	it('does not connect across the horizontal meridian', () => {
		// (-3,3) upper, (-3,-3) lower, (3,-3) lower: vertically adjacent across the hemifield boundary.
		const r = results({ [idAt(-3, 3)]: 'relative', [idAt(-3, -3)]: 'relative', [idAt(3, -3)]: 'relative' });
		expect(findClusters(r, pts)).toHaveLength(0);
		const r2 = results({ [idAt(-3, 3)]: 'relative', [idAt(3, 3)]: 'relative', [idAt(9, 3)]: 'relative', [idAt(3, -3)]: 'relative' });
		const c = findClusters(r2, pts);
		expect(c).toHaveLength(1);
		expect(c[0].pointIds).not.toContain(idAt(3, -3));
	});
	it('excludes the two blind-spot-adjacent points', () => {
		const r = results({ [idAt(15, 3)]: 'absolute', [idAt(15, -3)]: 'absolute', [idAt(21, 3)]: 'relative', [idAt(21, -3)]: 'relative' });
		expect(findClusters(r, pts)).toHaveLength(0);
		const r2 = results({ [idAt(15, 3)]: 'absolute', [idAt(21, 3)]: 'relative', [idAt(21, 9)]: 'relative', [idAt(15, 9)]: 'relative' });
		expect(findClusters(r2, pts)[0].pointIds.sort()).toEqual([idAt(21, 3), idAt(21, 9), idAt(15, 9)].sort());
	});
	it('two points are not a cluster; diagonal adjacency counts', () => {
		expect(findClusters(results({ [idAt(-3, 9)]: 'relative', [idAt(3, 15)]: 'relative' }), pts)).toHaveLength(0);
		expect(findClusters(results({ [idAt(-3, 9)]: 'relative', [idAt(3, 15)]: 'relative', [idAt(9, 21)]: 'absolute' }), pts)).toHaveLength(1);
	});
	it('uses the configured central supplement radius when finding clusters', () => {
		const central = gridForEye('OD', DEFAULT_CONFIG.grid, { central: true });
		const r = central.map((p) => ({ pointId: p.id, classification: (p.id === 'C01' || p.id === 'C02' || p.id === 'C03') ? 'relative' as const : 'normal' as const, confidence: 'normal' as const, presentationsCount: 1 }));
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.grid.central_supplement.connect_within_deg = 0;
		expect(findClusters(r, central, cfg)).toHaveLength(0);
	});
});

describe('tier assignment', () => {
	const tier = (defects: Record<string, PointClassification>, reliable = true, abortReason: 'demo_failed' | null = null) => {
		const r = results(defects);
		return assignTier({ results: r, clusters: findClusters(r, pts), reliable, abortReason });
	};
	it('GREEN when nothing is wrong', () => expect(tier({})).toBe('GREEN'));
	it('RED on a cluster', () => expect(tier({ [idAt(-27, -3)]: 'relative', [idAt(-21, -3)]: 'relative', [idAt(-21, -9)]: 'relative' })).toBe('RED'));
	it('RED on >= 7 scattered non-normal points, AMBER on 6', () => {
		const six = { [idAt(-27, 3)]: 'relative', [idAt(21, 3)]: 'relative', [idAt(-9, 21)]: 'relative', [idAt(9, -21)]: 'relative', [idAt(3, 9)]: 'relative', [idAt(-15, -15)]: 'relative' } as const;
		expect(tier(six)).toBe('AMBER');
		expect(tier({ ...six, [idAt(15, 15)]: 'relative' })).toBe('RED');
	});
	it('RED on >= 3 absolute points, AMBER on 2', () => {
		expect(tier({ [idAt(-27, 3)]: 'absolute', [idAt(9, -21)]: 'absolute' })).toBe('AMBER');
		expect(tier({ [idAt(-27, 3)]: 'absolute', [idAt(9, -21)]: 'absolute', [idAt(3, 9)]: 'absolute' })).toBe('RED');
	});
	it('AMBER on 3-6 scattered non-normal points or one absolute', () => {
		expect(tier({ [idAt(-27, 3)]: 'relative', [idAt(21, 3)]: 'relative', [idAt(-9, 21)]: 'relative' })).toBe('AMBER');
		expect(tier({ [idAt(-27, 3)]: 'absolute' })).toBe('AMBER');
		expect(tier({ [idAt(-27, 3)]: 'relative', [idAt(9, -21)]: 'relative' })).toBe('GREEN');
	});
	it('unreliable: >= 2 non-normal -> AMBER, otherwise RETEST', () => {
		expect(tier({ [idAt(-27, 3)]: 'relative', [idAt(9, -21)]: 'relative' }, false)).toBe('AMBER');
		expect(tier({ [idAt(-27, 3)]: 'relative' }, false)).toBe('RETEST');
		expect(tier({}, false)).toBe('RETEST');
		expect(tier({ [idAt(-27, -3)]: 'relative', [idAt(-21, -3)]: 'relative', [idAt(-21, -9)]: 'relative' }, false)).toBe('RED');
	});
	it('demo_failed -> RETEST', () => expect(tier({}, true, 'demo_failed')).toBe('RETEST'));
	it('operator or fullscreen abort -> RETEST even with an otherwise clean or RED pattern', () => {
		const r = results({});
		expect(assignTier({ results: r, clusters: [], reliable: true, abortReason: 'operator' })).toBe('RETEST');
		const red = results({ [idAt(-27, -3)]: 'absolute', [idAt(-21, -3)]: 'absolute', [idAt(-21, -9)]: 'absolute' });
		expect(assignTier({ results: red, clusters: findClusters(red, pts), reliable: true, abortReason: 'fullscreen_lost' })).toBe('RETEST');
		expect(actionSentence('RETEST', 'operator', null)).toMatch(/Test not completed \(operator\)/);
	});
	it('false-negative failure: RED only with a cluster containing an absolute point, otherwise RETEST', () => {
		const withReasons = (defects: Record<string, PointClassification>, reasons: ('false_negatives' | 'false_positives' | 'fixation_losses')[]) => {
			const r = results(defects);
			const cfg = structuredClone(DEFAULT_CONFIG);
			cfg.protocol.tier.fn_failure_requires_absolute_cluster_for_red = true;
			cfg.protocol.tier.fp_failure_requires_retest = true;
			return assignTier({ results: r, clusters: findClusters(r, pts), reliable: false, reasons, abortReason: null }, cfg);
		};
		// Seven scattered relative points remain unresolved when the provisional FN gate is enabled.
		const scattered = { [idAt(-27, 3)]: 'relative', [idAt(21, 3)]: 'relative', [idAt(-9, 21)]: 'relative', [idAt(9, -21)]: 'relative', [idAt(3, 9)]: 'relative', [idAt(-15, -15)]: 'relative', [idAt(15, 15)]: 'relative' } as const;
		expect(withReasons(scattered, ['false_negatives'])).toBe('RETEST');
		expect(withReasons(scattered, ['fixation_losses'])).toBe('RED');
		// A relative-only cluster is not strong enough; an absolute point inside it preserves a coherent severe finding.
		expect(withReasons({ [idAt(-27, -3)]: 'relative', [idAt(-21, -3)]: 'relative', [idAt(-21, -9)]: 'relative' }, ['false_negatives'])).toBe('RETEST');
		expect(withReasons({ [idAt(-27, -3)]: 'relative', [idAt(-21, -3)]: 'absolute', [idAt(-21, -9)]: 'relative' }, ['false_negatives'])).toBe('RED');
		// AMBER pattern under FN failure remains unresolved.
		expect(withReasons({ [idAt(-27, 3)]: 'absolute' }, ['false_negatives'])).toBe('RETEST');
		// FP and FN both failed -> RETEST even with a strong cluster
		expect(withReasons({ [idAt(-27, -3)]: 'absolute', [idAt(-21, -3)]: 'absolute', [idAt(-21, -9)]: 'absolute' }, ['false_positives', 'false_negatives'])).toBe('RETEST');
		// A failed FP index requires a repeat even with a strong spatial pattern.
		expect(withReasons({ [idAt(-27, -3)]: 'absolute', [idAt(-21, -3)]: 'absolute', [idAt(-21, -9)]: 'absolute' }, ['false_positives'])).toBe('RETEST');
	});
	it('blind-spot-adjacent points are excluded from counts by default', () => {
		expect(tier({ [idAt(15, -3)]: 'absolute' })).toBe('GREEN');
		expect(tier({ [idAt(15, -3)]: 'absolute', [idAt(15, 3)]: 'absolute' })).toBe('GREEN');
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.protocol.tier.exclude_blind_spot_adjacent_from_counts = false;
		const r = results({ [idAt(15, -3)]: 'absolute' });
		expect(assignTier({ results: r, clusters: [], reliable: true, abortReason: null }, cfg)).toBe('AMBER');
	});
});

describe('reliability', () => {
	it('thresholds: FL > 20 %, FP > 15 %, FN > 20 % (FN tightened from 33 % in config 1.3.0)', () => {
		expect(assessReliability({ flCount: 2, flTotal: 10, fpCount: 1, fpTotal: 7, fnCount: 1, fnTotal: 5 }, 0).reliable).toBe(true);
		expect(assessReliability({ flCount: 0, flTotal: 10, fpCount: 0, fpTotal: 7, fnCount: 1, fnTotal: 4 }, 0).reasons).toEqual(['false_negatives']); // 25 % > 20 %
		expect(assessReliability({ flCount: 3, flTotal: 10, fpCount: 0, fpTotal: 7, fnCount: 0, fnTotal: 3 }, 0).reasons).toEqual(['fixation_losses']);
		expect(assessReliability({ flCount: 0, flTotal: 10, fpCount: 2, fpTotal: 7, fnCount: 0, fnTotal: 3 }, 0).reasons).toEqual(['false_positives']);
		expect(assessReliability({ flCount: 0, flTotal: 10, fpCount: 0, fpTotal: 7, fnCount: 2, fnTotal: 9 }, 0).reasons).toEqual(['false_negatives']);
		expect(assessReliability({ flCount: 0, flTotal: 0, fpCount: 0, fpTotal: 0, fnCount: 0, fnTotal: 0 }, 0).reliable).toBe(false);
		expect(assessReliability({ flCount: 0, flTotal: 0, fpCount: 0, fpTotal: 0, fnCount: 0, fnTotal: 0 }, 0).reasons).toContain('insufficient_catch_trials');
	});
	it('fixation losses and three pauses are reported as warnings; any other reason still makes the test unreliable', () => {
		const warned = assessReliability({ flCount: 9, flTotal: 10, fpCount: 0, fpTotal: 7, fnCount: 0, fnTotal: 3 }, 3);
		expect(warned.reasons).toEqual(['fixation_losses', 'too_many_pauses']);
		expect(warned.reliable).toBe(true);
		expect(assessReliability({ flCount: 9, flTotal: 10, fpCount: 2, fpTotal: 7, fnCount: 0, fnTotal: 3 }, 0).reliable).toBe(false);
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.protocol.reliability.warning_only = [];
		expect(assessReliability({ flCount: 9, flTotal: 10, fpCount: 0, fpTotal: 7, fnCount: 0, fnTotal: 3 }, 0, cfg).reliable).toBe(false);
	});
	it('counts are derived from presentation rows', () => {
		const rows = [rec('fixation_check', null, true), rec('fixation_check', null, false), rec('fp_catch', null, true), rec('fn_check', 'P01', false), rec('fn_check', 'P02', true)];
		expect(reliabilityCounts(rows)).toEqual({ flCount: 1, flTotal: 2, fpCount: 1, fpTotal: 1, fnCount: 1, fnTotal: 2 });
	});
});

describe('computeResult', () => {
	it('marks outer-ring points low confidence when the viewing-angle check failed', () => {
		const rows = pts.map((p) => rec('stimulus', p.id, true, 'screen1'));
		const r = computeResult(rows, { points: pts, angleOk: false, blindSpotStatus: 'mapped', pauses: 0, abortReason: null });
		const low = r.points.filter((p) => p.confidence === 'low').map((p) => p.pointId);
		const outer = pts.filter((p) => p.eccentricity >= 21).map((p) => p.id);
		expect(low.sort()).toEqual(outer.sort());
		expect(r.tier).toBe('RETEST'); // no blank catch evidence means the field is unresolved
		const ok = computeResult(rows, { points: pts, angleOk: true, blindSpotStatus: 'mapped', pauses: 0, abortReason: null });
		expect(ok.points.every((p) => p.confidence === 'normal')).toBe(true);
	});
	it('marks incomplete points and an unreliable anchor unresolved', () => {
		const rows = pts.map((p) => rec('stimulus', p.id, true, 'screen1'));
		rows.pop();
		const r = computeResult(rows, { points: pts, angleOk: true, blindSpotStatus: 'mapped', pauses: 0, abortReason: null, anchorStatus: 'unreliable' });
		expect(r.reliability.reasons).toEqual(expect.arrayContaining(['incomplete_test', 'anchor_unreliable', 'insufficient_catch_trials']));
		expect(r.reliability.reliable).toBe(false);
		expect(r.tier).toBe('RETEST');
	});
	it('shared reliability helper matches compute-time completeness checks', () => {
		const points = pts.map((p) => ({ pointId: p.id, classification: 'normal' as const, confidence: 'normal' as const, presentationsCount: 1 }));
		const result = assessTestReliability({ flCount: 0, flTotal: 1, fpCount: 0, fpTotal: 1, fnCount: 0, fnTotal: 0 }, 0, { points, anchorStatus: 'ok', abortReason: null });
		expect(result.reliable).toBe(true);
	});
	it('works on a reduced grid (omitted points are simply absent)', () => {
		const reduced: EyePoint[] = pts.filter((p) => Math.abs(p.y) !== 21);
		const rows = reduced.map((p) => rec('stimulus', p.id, true, 'screen1'));
		expect(computeResult(rows, { points: reduced, angleOk: true, blindSpotStatus: 'mapped', pauses: 0, abortReason: null }).points).toHaveLength(46);
	});
});

describe('central 10 degree rule', () => {
	const allPts = gridForEye('OD', DEFAULT_CONFIG.grid, { central: true });
	const all = (defects: Record<string, PointClassification>): PointResult[] =>
		allPts.map((p) => ({ pointId: p.id, classification: defects[p.id] ?? 'normal', confidence: 'normal', presentationsCount: 1 }));
	const tierAll = (defects: Record<string, PointClassification>) => {
		const r = all(defects);
		return assignTier({ results: r, clusters: findClusters(r, allPts), reliable: true, abortReason: null, points: allPts });
	};
	it('two relative points inside 10 degrees in one hemifield -> AMBER', () => {
		expect(tierAll({ C01: 'relative', C02: 'relative' })).toBe('AMBER');
		expect(tierAll({ [idAt(-3, 3)]: 'relative', C04: 'relative' })).toBe('AMBER');
	});
	it('one relative central point, or two in opposite hemifields, is not enough', () => {
		expect(tierAll({ C01: 'relative' })).toBe('GREEN');
		expect(tierAll({ C01: 'relative', C06: 'relative' })).toBe('GREEN');
	});
	it('two peripheral relative points are still GREEN; a central cluster is RED', () => {
		expect(tierAll({ [idAt(-27, 3)]: 'relative', [idAt(-21, 3)]: 'relative' })).toBe('GREEN');
		expect(tierAll({ [idAt(-3, 3)]: 'relative', C02: 'relative', C04: 'absolute' })).toBe('RED');
	});
	it('two absolute points: RED when connected in one hemifield, otherwise AMBER', () => {
		expect(tierAll({ [idAt(-27, 3)]: 'absolute', [idAt(-21, 3)]: 'absolute' })).toBe('RED');
		expect(tierAll({ [idAt(-3, 3)]: 'absolute', C02: 'absolute' })).toBe('RED');
		expect(tierAll({ [idAt(-27, 3)]: 'absolute', [idAt(9, 3)]: 'absolute' })).toBe('AMBER');
		expect(tierAll({ [idAt(-27, 3)]: 'absolute', [idAt(-27, -3)]: 'absolute' })).toBe('AMBER'); // across the horizontal meridian
		expect(tierAll({ [idAt(-15, 9)]: 'absolute', [idAt(-9, 9)]: 'relative' })).toBe('AMBER');
	});
	it('after a failed false-negative check a connected absolute pair is RETEST; a cluster of three is RED', () => {
		const tier = (defects: Record<string, PointClassification>) => {
			const r = all(defects);
			return assignTier({ results: r, clusters: findClusters(r, allPts), reliable: false, reasons: ['false_negatives'], abortReason: null, points: allPts });
		};
		const pair = { [idAt(-27, 3)]: 'absolute', [idAt(-21, 3)]: 'absolute' } as const;
		expect(tier(pair)).toBe('RETEST');
		expect(tier({ ...pair, [idAt(-21, 9)]: 'relative' })).toBe('RED');
	});
	it('without point geometry the rule is skipped', () => {
		const r = all({ C01: 'relative', C02: 'relative' });
		expect(assignTier({ results: r, clusters: [], reliable: true, abortReason: null })).toBe('GREEN');
	});
	it('applies to the plain 24-2 as well: two relative standard points inside 10 degrees in one hemifield -> AMBER (decision 2026-09-12)', () => {
		const plain = gridForEye('OD', DEFAULT_CONFIG.grid, { central: false });
		expect(plain.filter((p) => p.eccentricity <= DEFAULT_CONFIG.protocol.central_supplement.central_deg)).toHaveLength(12);
		const results = (defects: Record<string, PointClassification>): PointResult[] =>
			plain.map((p) => ({ pointId: p.id, classification: defects[p.id] ?? 'normal', confidence: 'normal', presentationsCount: 1 }));
		const tier = (defects: Record<string, PointClassification>) => {
			const r = results(defects);
			return assignTier({ results: r, clusters: findClusters(r, plain), reliable: true, abortReason: null, points: plain });
		};
		expect(tier({ [idAt(-3, 3)]: 'relative', [idAt(-9, 3)]: 'relative' })).toBe('AMBER');
		expect(tier({ [idAt(-3, 3)]: 'relative' })).toBe('GREEN');
		expect(tier({ [idAt(-3, 3)]: 'relative', [idAt(-3, -3)]: 'relative' })).toBe('GREEN'); // opposite hemifields
		expect(tier({ [idAt(-27, 3)]: 'relative', [idAt(-21, 3)]: 'relative' })).toBe('GREEN'); // outside 10 degrees
	});
});

describe('action sentence', () => {
	it('a GREEN with a persistently high anchor carries the near-maximum-brightness caveat', () => {
		expect(actionSentence('GREEN', null, null, 'ok')).toBe(TIER_ACTION.GREEN);
		expect(actionSentence('GREEN', null, null, 'high')).toMatch(/moderate loss not excluded/);
		expect(actionSentence('AMBER', null, null, 'high')).toBe(TIER_ACTION.AMBER);
		expect(actionSentence('RETEST', 'operator', null, 'high')).toMatch(/Test not completed/);
	});
});

describe('gross field check classification', () => {
	const GROSS = DEFAULT_CONFIG.protocol.gross_field.points_od_frame;
	/** Build gross_check rows: each point presented twice; `seenAt(x,y)` decides whether the point is ever seen. */
	const grossRows = (seenAt: (x: number, y: number) => boolean): PresentationRecord[] =>
		GROSS.flatMap(([x, y], i) =>
			[0, 1].map(() => ({ ...rec('gross_check', `G${String(i + 1).padStart(2, '0')}`, seenAt(x, y)), xDeg: x, yDeg: y, contrast: 9, sizeDeg: 1.72, windowMs: 2000 }))
		);
	it('returns null when no gross check ran', () => expect(classifyGrossField([rec('stimulus', 'P01', true, 'screen1')])).toBeNull());
	it('hemianopia: one half missed, other half seen -> severe_loss', () => {
		expect(classifyGrossField(grossRows((x) => x < 0))).toBe('severe_loss');
		expect(classifyGrossField(grossRows((_x, y) => y > 0))).toBe('severe_loss');
	});
	it('a whole quadrant missed -> severe_loss', () => expect(classifyGrossField(grossRows((x, y) => !(x < 0 && y > 0)))).toBe('severe_loss'));
	it('all seen or nearly all seen -> task_not_understood', () => {
		expect(classifyGrossField(grossRows(() => true))).toBe('task_not_understood');
		expect(classifyGrossField(grossRows((x, y) => !(x === -15 && y === 15)))).toBe('task_not_understood');
		expect(classifyGrossField(grossRows((x, y) => !(Math.abs(x) === 15 && y === 15)))).toBe('task_not_understood'); // 10 of 12 seen wins over the missed-corner rules
	});
	it('nothing seen (non-responder) -> no_signal, never severe_loss', () => expect(classifyGrossField(grossRows(() => false))).toBe('no_signal'));
	it('a dense missed half needs confirmed vision opposite it', () => {
		// three of the four central points seen and everything outside missed: a central island with one lapse
		expect(classifyGrossField(grossRows((x, y) => Math.abs(x) === 3 && Math.abs(y) === 3 && !(x === 3 && y === -3)))).toBe('severe_loss');
		// only two central points seen: not enough for an island, no half has confirmed vision
		expect(classifyGrossField(grossRows((x, y) => x === -3 && Math.abs(y) === 3))).toBe('no_signal');
		// macular-sparing hemianopia: right half missed except the two central points, left half fully seen
		expect(classifyGrossField(grossRows((x) => x < 0 || Math.abs(x) === 3))).toBe('severe_loss');
		// concentric loss: the four outer points missed, all inner points seen
		expect(classifyGrossField(grossRows((x, y) => !(Math.abs(x) === 15 && Math.abs(y) === 15)))).toBe('severe_loss');
		// central island: only the four innermost points seen (ring scotoma / end-stage), one stray hit tolerated
		expect(classifyGrossField(grossRows((x, y) => Math.abs(x) === 3 && Math.abs(y) === 3))).toBe('severe_loss');
		expect(classifyGrossField(grossRows((x, y) => (Math.abs(x) === 3 && Math.abs(y) === 3) || (x === 9 && y === 9)))).toBe('severe_loss');
		// island plus two upper hits: the lower half is missed with confirmed vision above -> coherent (inferior loss)
		expect(classifyGrossField(grossRows((x, y) => (Math.abs(x) === 3 && Math.abs(y) === 3) || (x === 9 && y === 9) || (x === -9 && y === 9)))).toBe('severe_loss');
		// island plus two diagonal mid-ring hits: the outer ring is fully missed with 6 of 8 inside seen -> concentric
		expect(classifyGrossField(grossRows((x, y) => (Math.abs(x) === 3 && Math.abs(y) === 3) || (x === 9 && y === 9) || (x === -9 && y === -9)))).toBe('severe_loss');
		// island plus two outer corners: mid ring missed, outer ring partly seen: no half, quadrant or ring is coherent
		expect(classifyGrossField(grossRows((x, y) => (Math.abs(x) === 3 && Math.abs(y) === 3) || (x === 15 && y === 15) || (x === -15 && y === -15)))).toBe('no_signal');
		// island with one lapsed central point still counts
		expect(classifyGrossField(grossRows((x, y) => Math.abs(x) === 3 && Math.abs(y) === 3 && !(x === 3 && y === 3)))).toBe('severe_loss');
		// three outer corners missed is not a ring
		expect(classifyGrossField(grossRows((x, y) => !(Math.abs(x) === 15 && Math.abs(y) === 15) || (x === 15 && y === 15)))).toBe('no_signal');
		// left half fully missed but only 3 seen on the right -> not enough confirmed vision
		expect(classifyGrossField(grossRows((x, y) => x > 0 && !(x === 15 && y === 15) && !(x === 15 && y === -15) && !(x === 9 && y === 9)))).toBe('no_signal');
	});
	it('random presses on blanks void the gross check -> no_signal', () => {
		const rows = grossRows((x) => x < 0);
		const blanks = [0, 1, 2, 3].map(() => ({ ...rec('fp_catch', null, true), seq: rows[5].seq }));
		expect(classifyGrossField([...rows.slice(0, 6), ...blanks, ...rows.slice(6)])).toBe('no_signal');
		const cleanBlanks = [0, 1, 2, 3].map(() => ({ ...rec('fp_catch', null, false), seq: rows[5].seq }));
		expect(classifyGrossField([...rows.slice(0, 6), ...cleanBlanks, ...rows.slice(6)])).toBe('severe_loss');
		const oneStray = [true, false, false, false].map((seen) => ({ ...rec('fp_catch', null, seen), seq: rows[5].seq }));
		expect(classifyGrossField([...rows.slice(0, 6), ...oneStray, ...rows.slice(6)])).toBe('severe_loss'); // one press on four blanks does not void it
	});
	it('scattered misses without a coherent region -> no_signal', () => {
		// miss one point in each quadrant (4 missed, 8 seen): no quadrant fully missed, no half with >= 4 missed
		expect(classifyGrossField(grossRows((x, y) => Math.abs(x) !== 9 || Math.abs(y) !== 9))).toBe('no_signal');
	});
	it('a point must be seen on both presentations to count as seen; one stray press on a blind point does not break the region', () => {
		const rows = grossRows((x) => x < 0);
		// A stray press makes that point partial; it is neutral and does not count as a confirmed miss.
		const idx = rows.findIndex((r) => r.xDeg === 9 && r.yDeg === 9);
		rows[idx] = { ...rows[idx], responseMs: 500 };
		expect(classifyGrossField(rows)).toBe('severe_loss');
		// but a point seen only once on the seeing side is not confirmed vision
		const rows2 = grossRows((x) => x < 0);
		for (let i = 0; i < rows2.length; i += 2) if (rows2[i].xDeg < 0) rows2[i + 1] = { ...rows2[i + 1], responseMs: null };
		expect(classifyGrossField(rows2)).toBe('no_signal');
	});
	it('incomplete or malformed gross sets remain unresolved', () => {
		const rows = grossRows((x) => x < 0);
		expect(classifyGrossField(rows.slice(0, -1))).toBe('no_signal');
		const malformed = rows.map((r, i) => i === 0 ? { ...r, xDeg: r.xDeg + 1 } : r);
		expect(classifyGrossField(malformed)).toBe('no_signal');
		const malformedRepeat = rows.map((r, i) => i === 1 ? { ...r, yDeg: r.yDeg + 1 } : r);
		expect(classifyGrossField(malformedRepeat)).toBe('no_signal');
	});
	it('tier: demo_failed + severe_loss -> RED, otherwise RETEST; action sentences differ', () => {
		const base = { results: results({}), clusters: [], reliable: true, abortReason: 'demo_failed' as const };
		 expect(assignTier({ ...base, grossField: 'severe_loss' })).toBe('RED');
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.protocol.tier.fp_failure_requires_retest = true;
		expect(assignTier({ ...base, grossField: 'severe_loss', reasons: ['false_positives'] }, cfg)).toBe('RETEST');
		expect(assignTier({ ...base, grossField: 'task_not_understood' })).toBe('RETEST');
		expect(assignTier({ ...base, grossField: 'no_signal' })).toBe('RETEST');
		expect(assignTier({ ...base, grossField: null })).toBe('RETEST');
		expect(actionSentence('RED', 'demo_failed', 'severe_loss')).toMatch(/severe loss suspected/);
		expect(actionSentence('RED', 'gross_recheck', 'severe_loss')).toMatch(/gross recheck/);
		expect(actionSentence('RETEST', 'demo_failed', 'severe_loss')).toMatch(/unreliable/);
		expect(actionSentence('RETEST', 'gross_recheck', 'severe_loss')).not.toMatch(/Refer within/);
		expect(actionSentence('RETEST', 'gross_recheck', 'task_not_understood')).toMatch(/did not establish a normal standard field/);
		expect(actionSentence('RETEST', 'demo_failed', 'no_signal')).toMatch(/Repeat demonstration once today/);
		expect(actionSentence('GREEN', null, null)).toBe('No field-based priority');
	});
});
