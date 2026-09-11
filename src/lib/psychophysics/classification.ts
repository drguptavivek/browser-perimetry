/**
 * Point classification, clusters, reliability and tier (protocol 5.2, 5.3).
 * Everything is derived from raw presentation rows plus test metadata so the server can reprocess
 * any test under a different config version without touching the original result.
 */
import type { ConfigBundle } from './config';
import { DEFAULT_CONFIG } from './config';
import { blindSpotAdjacentIds, hemifieldOf, neighbourIds } from './grid';
import type {
	AbortReason,
	BlindSpotStatus,
	Cluster,
	EyePoint,
	GrossFieldStatus,
	PointClassification,
	PointResult,
	PresentationRecord,
	ReliabilityCounts,
	ReliabilityResult,
	Tier
} from './types';

export interface ClassificationContext {
	points: readonly EyePoint[];
	angleOk: boolean;
	blindSpotStatus: BlindSpotStatus;
	pauses: number;
	abortReason: AbortReason | null;
	cfg?: ConfigBundle;
}

export function classifyPoint(records: readonly PresentationRecord[]): PointClassification {
	const stim = records.filter((r) => r.kind === 'stimulus');
	if (stim.length === 0) return 'untested';
	const cmax = stim.filter((r) => r.classificationPass === 'cmax');
	if (cmax.length > 0) {
		// The last C_max presentation decides.
		return cmax[cmax.length - 1].responseMs !== null ? 'relative' : 'absolute';
	}
	const seenAtScreening = stim.some((r) => r.responseMs !== null);
	if (seenAtScreening) {
		// Seen at screening level, and the adaptive pass did not escalate to C_max: normal.
		// If the test was aborted after a second miss but before C_max, the point is incomplete.
		const misses = stim.filter((r) => r.responseMs === null).length;
		return misses >= 2 ? 'untested' : 'normal';
	}
	return 'untested';
}

export function classifyPoints(presentations: readonly PresentationRecord[], ctx: ClassificationContext): PointResult[] {
	const cfg = ctx.cfg ?? DEFAULT_CONFIG;
	const byPoint = new Map<string, PresentationRecord[]>();
	for (const r of presentations) {
		if (r.kind !== 'stimulus' || !r.pointId) continue;
		let arr = byPoint.get(r.pointId);
		if (!arr) byPoint.set(r.pointId, (arr = []));
		arr.push(r);
	}
	return ctx.points.map((pt) => {
		const recs = byPoint.get(pt.id) ?? [];
		const lowConfidence = !ctx.angleOk && pt.eccentricity >= cfg.protocol.low_confidence_eccentricity_deg;
		return {
			pointId: pt.id,
			classification: classifyPoint(recs),
			confidence: lowConfidence ? 'low' : 'normal',
			presentationsCount: recs.length
		};
	});
}

/**
 * Clusters: >= N relative/absolute points, 8-connected, within one hemifield,
 * excluding the two points adjacent to the blind spot.
 */
export function findClusters(
	results: readonly PointResult[],
	points: readonly EyePoint[],
	cfg: ConfigBundle = DEFAULT_CONFIG
): Cluster[] {
	const excluded = new Set(blindSpotAdjacentIds(cfg.grid));
	const byId = new Map(points.map((p) => [p.id, p]));
	const defective = new Set(
		results
			.filter((r) => (r.classification === 'relative' || r.classification === 'absolute') && !excluded.has(r.pointId))
			.map((r) => r.pointId)
	);
	const defectivePoints = [...defective].map((id) => byId.get(id)!).filter(Boolean);
	const visited = new Set<string>();
	const clusters: Cluster[] = [];
	for (const start of defectivePoints) {
		if (visited.has(start.id)) continue;
		const hemi = hemifieldOf(start.y);
		const stack = [start];
		const members: string[] = [];
		visited.add(start.id);
		while (stack.length) {
			const p = stack.pop()!;
			members.push(p.id);
			for (const nid of neighbourIds(p, defectivePoints, cfg.grid.spacing_deg)) {
				const n = byId.get(nid)!;
				if (visited.has(nid) || hemifieldOf(n.y) !== hemi) continue;
				visited.add(nid);
				stack.push(n);
			}
		}
		if (members.length >= cfg.protocol.tier.cluster_min_size) clusters.push({ hemifield: hemi, pointIds: members.sort() });
	}
	return clusters;
}

export function reliabilityCounts(presentations: readonly PresentationRecord[]): ReliabilityCounts {
	const c: ReliabilityCounts = { flCount: 0, flTotal: 0, fpCount: 0, fpTotal: 0, fnCount: 0, fnTotal: 0 };
	for (const r of presentations) {
		if (r.kind === 'fixation_check') {
			c.flTotal++;
			if (r.responseMs !== null) c.flCount++;
		} else if (r.kind === 'fp_catch') {
			c.fpTotal++;
			if (r.responseMs !== null) c.fpCount++;
		} else if (r.kind === 'fn_check') {
			c.fnTotal++;
			if (r.responseMs === null) c.fnCount++;
		}
	}
	return c;
}

export function assessReliability(
	counts: ReliabilityCounts,
	pauses: number,
	cfg: ConfigBundle = DEFAULT_CONFIG
): ReliabilityResult {
	const t = cfg.protocol.reliability;
	const frac = (n: number, d: number) => (d > 0 ? n / d : 0);
	const reasons: ReliabilityResult['reasons'] = [];
	if (frac(counts.flCount, counts.flTotal) > t.fl_max_fraction) reasons.push('fixation_losses');
	if (frac(counts.fpCount, counts.fpTotal) > t.fp_max_fraction) reasons.push('false_positives');
	if (frac(counts.fnCount, counts.fnTotal) > t.fn_max_fraction) reasons.push('false_negatives');
	if (pauses >= cfg.protocol.intervention.max_pauses_before_unreliable) reasons.push('too_many_pauses');
	return { ...counts, pauses, reliable: reasons.length === 0, reasons };
}

/**
 * Points that count towards tier totals. The two points adjacent to the blind spot lie partly inside the
 * physiological blind spot in most eyes, so by default they are reported but excluded from the counts
 * (as they are from clusters). Controlled by protocol.tier.exclude_blind_spot_adjacent_from_counts.
 */
export function countablePoints(results: readonly PointResult[], cfg: ConfigBundle = DEFAULT_CONFIG): PointResult[] {
	if (!cfg.protocol.tier.exclude_blind_spot_adjacent_from_counts) return [...results];
	const excluded = new Set(blindSpotAdjacentIds(cfg.grid));
	return results.filter((r) => !excluded.has(r.pointId));
}

/**
 * Gross field check classification (after a failed demonstration). A point is seen only if seen on every
 * presentation (a stray press on a blind location must not break up a coherent missed region). Severe loss requires a dense missed region AND confirmed vision elsewhere: one half of the
 * field (vertical or horizontal split) with >= half_missed_min of its 6 points missed while the opposite
 * half has >= opposite_half_seen_min seen (4 of 6 allows macular sparing), or a whole quadrant missed while
 * >= quadrant_other_seen_min of the other 9 points are seen, or the whole outer ring missed while
 * >= ring_missed_all_inner_seen_min of the inner 8 are seen (concentric loss), or only a central island
 * survives (at least three of the four innermost points seen, at most one stray hit outside). Seeing >= understood_min_seen points means the spots were visible and the
 * demonstration failure was about the task. Pressing on more than fp_max_fraction of the blanks means the
 * presses carry no spatial information (at least fp_min_count presses, so one stray press does not void the
 * check). Anything else is no_signal.
 */
export type GrossRegion =
	| 'left_half'
	| 'right_half'
	| 'upper_half'
	| 'lower_half'
	| 'quadrant_UL'
	| 'quadrant_UR'
	| 'quadrant_LL'
	| 'quadrant_LR'
	| 'outer_ring'
	| 'central_island_only';

export interface GrossAnalysis {
	status: GrossFieldStatus;
	/** The coherent missed region behind a severe_loss verdict (screen frame: left/right as seen by the patient). */
	region: GrossRegion | null;
	seen: number;
	total: number;
}

/** The subset of a presentation row the gross analysis needs (client records and server rows both satisfy it). */
export type GrossRowLike = Pick<PresentationRecord, 'kind' | 'pointId' | 'seq' | 'xDeg' | 'yDeg' | 'responseMs'>;

export function classifyGrossField(presentations: readonly GrossRowLike[], cfg: ConfigBundle = DEFAULT_CONFIG): GrossFieldStatus | null {
	return analyseGrossField(presentations, cfg)?.status ?? null;
}

/** Full gross-check analysis: verdict plus the missed region that produced it. */
export function analyseGrossField(presentations: readonly GrossRowLike[], cfg: ConfigBundle = DEFAULT_CONFIG): GrossAnalysis | null {
	const rows = presentations.filter((r) => r.kind === 'gross_check' && r.pointId);
	if (rows.length === 0) return null;
	const g = cfg.protocol.gross_field;
	const firstSeq = rows[0].seq;
	const lastSeq = rows[rows.length - 1].seq;
	const blanks = presentations.filter((r) => r.kind === 'fp_catch' && r.seq >= firstSeq && r.seq <= lastSeq);
	const fpCount = blanks.filter((r) => r.responseMs !== null).length;
	const fpFraction = blanks.length ? fpCount / blanks.length : 0;
	// A point counts as seen only when it was seen on every presentation: a single stray press landing on a
	// blind location must not break up a coherent missed region.
	const byPoint = new Map<string, { x: number; y: number; shown: number; hits: number }>();
	for (const r of rows) {
		const cur = byPoint.get(r.pointId!) ?? { x: r.xDeg, y: r.yDeg, shown: 0, hits: 0 };
		cur.shown++;
		if (r.responseMs !== null) cur.hits++;
		byPoint.set(r.pointId!, cur);
	}
	const pts = [...byPoint.values()].map((p) => ({ x: p.x, y: p.y, seen: p.hits === p.shown }));
	const seen = pts.filter((p) => p.seen).length;
	const total = pts.length;
	const verdict = (status: GrossFieldStatus, region: GrossRegion | null = null): GrossAnalysis => ({ status, region, seen, total });
	if (fpCount >= g.fp_min_count && fpFraction > g.fp_max_fraction) return verdict('no_signal'); // presses carry no spatial information
	if (seen >= g.understood_min_seen) return verdict('task_not_understood');
	type P = { x: number; y: number; seen: boolean };
	const missedIn = (pred: (p: P) => boolean) => pts.filter((p) => pred(p) && !p.seen).length;
	const seenIn = (pred: (p: P) => boolean) => pts.filter((p) => pred(p) && p.seen).length;
	const halves: [GrossRegion, (p: P) => boolean, (p: P) => boolean][] = [
		['left_half', (p) => p.x < 0, (p) => p.x > 0],
		['right_half', (p) => p.x > 0, (p) => p.x < 0],
		['upper_half', (p) => p.y > 0, (p) => p.y < 0],
		['lower_half', (p) => p.y < 0, (p) => p.y > 0]
	];
	for (const [region, half, opposite] of halves) {
		if (missedIn(half) >= g.half_missed_min && seenIn(opposite) >= g.opposite_half_seen_min) return verdict('severe_loss', region);
	}
	const quadrants: [GrossRegion, (p: P) => boolean][] = [
		['quadrant_UL', (p) => p.x < 0 && p.y > 0],
		['quadrant_UR', (p) => p.x > 0 && p.y > 0],
		['quadrant_LL', (p) => p.x < 0 && p.y < 0],
		['quadrant_LR', (p) => p.x > 0 && p.y < 0]
	];
	for (const [region, q] of quadrants) {
		const qTotal = pts.filter(q).length;
		if (qTotal > 0 && missedIn(q) === qTotal && seenIn((p) => !q(p)) >= g.quadrant_other_seen_min) return verdict('severe_loss', region);
	}
	// Concentric loss: everything beyond a ring boundary missed while everything inside it is seen.
	const eccs = [...new Set(pts.map((p) => Math.round(Math.hypot(p.x, p.y) * 100) / 100))].sort((a, b) => a - b);
	for (let k = 1; k < eccs.length; k++) {
		const boundary = eccs[k];
		const outer = (p: P) => Math.hypot(p.x, p.y) >= boundary - 0.01;
		const inner = (p: P) => !outer(p);
		const outerTotal = pts.filter(outer).length;
		const innerTotal = pts.filter(inner).length;
		if (k === eccs.length - 1) {
			// Outermost ring only: all missed, most of the inside seen.
			if (missedIn(outer) === outerTotal && seenIn(inner) >= g.ring_missed_all_inner_seen_min) return verdict('severe_loss', 'outer_ring');
		} else {
			// Central island: the inside seen (one lapse tolerated), at most one stray hit outside.
			if (seenIn(inner) >= innerTotal - 1 && missedIn(outer) >= outerTotal - 1) return verdict('severe_loss', 'central_island_only');
		}
	}
	return verdict('no_signal');
}

/**
 * Central-10-degree rule (Traynis 2014; Hood 2013): two or more non-normal points inside `central_deg` in one
 * hemifield are significant even without a cluster or three scattered points elsewhere.
 */
export function centralHemifieldDefect(results: readonly PointResult[], points: readonly EyePoint[] | undefined, cfg: ConfigBundle = DEFAULT_CONFIG): boolean {
	const c = cfg.protocol.central_supplement;
	if (!points) return false;
	const byId = new Map(points.map((p) => [p.id, p]));
	const counts = { upper: 0, lower: 0 };
	for (const r of results) {
		if (r.classification !== 'relative' && r.classification !== 'absolute') continue;
		const p = byId.get(r.pointId);
		if (!p || p.eccentricity > c.central_deg) continue;
		counts[p.hemifield]++;
	}
	return counts.upper >= c.relative_amber_min_per_hemifield || counts.lower >= c.relative_amber_min_per_hemifield;
}

export interface TierInput {
	results: readonly PointResult[];
	clusters: readonly Cluster[];
	reliable: boolean;
	/** Which reliability indices failed (empty when reliable). */
	reasons?: ReliabilityResult['reasons'];
	abortReason: AbortReason | null;
	grossField?: GrossFieldStatus | null;
	/** Point geometry, needed for the central-10-degree rule; omit to skip it. */
	points?: readonly EyePoint[];
}

/**
 * Tier assignment. Pattern rules first (cluster, >= 6 non-normal, >= 2 absolute -> RED; 3-5 non-normal or one
 * absolute -> AMBER), then the reliability overlay:
 * - false positives AND false negatives both failed: the presses carry no information -> RETEST (config flag);
 * - false negatives failed: the misses are untrustworthy, so RED stands only when a cluster contains an absolute
 *   point, and any other non-normal pattern becomes RETEST rather than a referral (config flag);
 * - any other reliability failure: AMBER when >= 2 non-normal points, else RETEST (as specified).
 */
export function assignTier(input: TierInput, cfg: ConfigBundle = DEFAULT_CONFIG): Tier {
	if (input.abortReason === 'demo_failed') return input.grossField === 'severe_loss' ? 'RED' : 'RETEST';
	// Any other abort (operator, fullscreen lost, error) leaves the field incompletely tested: RETEST.
	if (input.abortReason) return 'RETEST';
	const t = cfg.protocol.tier;
	const reasons = input.reasons ?? [];
	const fpFail = reasons.includes('false_positives');
	const fnFail = reasons.includes('false_negatives');
	if (t.unusable_when_fp_and_fn_fail && fpFail && fnFail) return 'RETEST';
	const counted = countablePoints(input.results, cfg);
	const nonNormal = counted.filter((r) => r.classification === 'relative' || r.classification === 'absolute').length;
	const absolute = counted.filter((r) => r.classification === 'absolute').length;
	const patternRed = input.clusters.length > 0 || nonNormal >= t.red_non_normal_min || absolute >= t.red_absolute_min;
	const patternAmber = nonNormal >= t.amber_non_normal_min || absolute >= 1 || centralHemifieldDefect(counted, input.points, cfg);
	if (t.fn_failure_requires_absolute_cluster_for_red && fnFail) {
		const absoluteIds = new Set(counted.filter((r) => r.classification === 'absolute').map((r) => r.pointId));
		const strongCluster = input.clusters.some((c) => c.pointIds.some((id) => absoluteIds.has(id)));
		return strongCluster ? 'RED' : 'RETEST';
	}
	if (patternRed) return 'RED';
	if (patternAmber) return 'AMBER';
	if (!input.reliable && nonNormal >= t.amber_unreliable_non_normal_min) return 'AMBER';
	if (!input.reliable) return 'RETEST';
	return 'GREEN';
}

export const TIER_ACTION: Record<Tier, string> = {
	RED: 'Refer within 2 weeks',
	AMBER: 'Routine referral',
	GREEN: 'No field-based priority',
	RETEST: 'Repeat test'
};

/** Action sentence, with the gross-field wording when the demonstration failed. */
export function actionSentence(tier: Tier, abortReason: AbortReason | null, grossField: GrossFieldStatus | null): string {
	if (abortReason === 'demo_failed') {
		if (grossField === 'severe_loss') return 'Refer within 2 weeks (severe loss suspected; demonstration not completed)';
		return 'Repeat demonstration once today; if it fails again, treat as possible severe loss and refer for formal perimetry';
	}
	if (abortReason) return `Test not completed (${abortReason.replace('_', ' ')}). Repeat test`;
	return TIER_ACTION[tier];
}

export interface ComputedResult {
	points: PointResult[];
	clusters: Cluster[];
	reliability: ReliabilityResult;
	grossField: GrossFieldStatus | null;
	tier: Tier;
	nonNormalCount: number;
	absoluteCount: number;
}

/** Full reprocessing entry point: raw presentations + metadata -> point results, reliability, tier. */
export function computeResult(presentations: readonly PresentationRecord[], ctx: ClassificationContext): ComputedResult {
	const cfg = ctx.cfg ?? DEFAULT_CONFIG;
	const points = classifyPoints(presentations, ctx);
	const clusters = findClusters(points, ctx.points, cfg);
	const reliability = assessReliability(reliabilityCounts(presentations), ctx.pauses, cfg);
	const grossField = classifyGrossField(presentations, cfg);
	const tier = assignTier({ results: points, clusters, reliable: reliability.reliable, reasons: reliability.reasons, abortReason: ctx.abortReason, grossField, points: ctx.points }, cfg);
	return {
		points,
		clusters,
		reliability,
		grossField,
		tier,
		nonNormalCount: countablePoints(points, cfg).filter((p) => p.classification === 'relative' || p.classification === 'absolute').length,
		absoluteCount: countablePoints(points, cfg).filter((p) => p.classification === 'absolute').length
	};
}
