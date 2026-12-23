/**
 * Point classification, clusters, reliability and tier (protocol 5.2, 5.3).
 * Everything is derived from raw presentation rows plus test metadata so the server can reprocess
 * any test under a different config version without touching the original result.
 */
import en from '../i18n/en.json';
import { englishText, type Message } from './messages';
import type { ConfigBundle } from './config';
import { DEFAULT_CONFIG } from './config';
import { blindSpotAdjacentIds, hemifieldOf, neighbourIds } from './grid';
import type {
	AbortReason,
	AnchorStatus,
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
	/** Anchor result from the runner. Omitted for legacy reprocessing records. */
	anchorStatus?: AnchorStatus;
	cfg?: ConfigBundle;
}

export interface ReliabilityContext {
	/** Every point in the recorded plan was completed to a classifiable endpoint. */
	incomplete?: boolean;
	anchorStatus?: AnchorStatus;
}

/**
 * Reliability entry point for a completed test. Reports and live scoring must use the same completeness
 * and anchor checks; callers that only have raw counts can continue using assessReliability() for legacy
 * summaries.
 */
export function assessTestReliability(
	counts: ReliabilityCounts,
	pauses: number,
	context: { points: readonly PointResult[]; anchorStatus?: AnchorStatus; abortReason?: AbortReason | null },
	cfg: ConfigBundle = DEFAULT_CONFIG
): ReliabilityResult {
	return assessReliability(counts, pauses, cfg, {
		incomplete: context.abortReason != null || context.points.some((p) => p.classification === 'untested'),
		anchorStatus: context.anchorStatus
	});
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
	cfg: ConfigBundle = DEFAULT_CONFIG,
	minSize = cfg.protocol.tier.cluster_min_size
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
			for (const nid of neighbourIds(p, defectivePoints, cfg.grid.spacing_deg, cfg.grid.central_supplement.connect_within_deg)) {
				const n = byId.get(nid)!;
				if (visited.has(nid) || hemifieldOf(n.y) !== hemi) continue;
				visited.add(nid);
				stack.push(n);
			}
		}
		if (members.length >= minSize) clusters.push({ hemifield: hemi, pointIds: members.sort() });
	}
	return clusters;
}

/** Connected absolute points in one hemifield, enough for RED. Real defects are connected; chance misses are usually apart. */
export function connectedAbsolute(results: readonly PointResult[], points: readonly EyePoint[], cfg: ConfigBundle = DEFAULT_CONFIG): Cluster[] {
	return findClusters(results.filter((r) => r.classification === 'absolute'), points, cfg, cfg.protocol.tier.red_connected_absolute_min);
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
	cfg: ConfigBundle = DEFAULT_CONFIG,
	context: ReliabilityContext = {}
): ReliabilityResult {
	const t = cfg.protocol.reliability;
	const frac = (n: number, d: number) => (d > 0 ? n / d : 0);
	const reasons: ReliabilityResult['reasons'] = [];
	const addReason = (reason: ReliabilityResult['reasons'][number]) => reasons.push(reason);
	if (frac(counts.flCount, counts.flTotal) > t.fl_max_fraction) reasons.push('fixation_losses');
	if (frac(counts.fpCount, counts.fpTotal) > t.fp_max_fraction) reasons.push('false_positives');
	if (frac(counts.fnCount, counts.fnTotal) > t.fn_max_fraction) reasons.push('false_negatives');
	if (pauses >= cfg.protocol.intervention.max_pauses_before_unreliable) reasons.push('too_many_pauses');
	if (context.incomplete) addReason('incomplete_test');
	if (context.anchorStatus === 'unreliable') addReason('anchor_unreliable');
	// A field without a blank catch has no evidence against anticipatory/random pressing. One catch is
	// the minimum observable denominator; the rate and thresholds remain config priors.
	if (counts.fpTotal === 0) addReason('insufficient_catch_trials');
	// Some reasons are only reported: they do not make the test unreliable or change the tier.
	return { ...counts, pauses, reliable: reasons.every((r) => t.warning_only.includes(r)), reasons };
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
	// blind location must not break up a coherent missed region. Before applying any spatial rule, require
	// the complete expected gross set and the configured repeat count. Partial records are unresolved, never
	// confirmed misses.
	const expected = g.points_od_frame.map(([x, y], i) => ({ id: `G${String(i + 1).padStart(2, '0')}`, x, y }));
	const expectedById = new Map(expected.map((p) => [p.id, p]));
	const byPoint = new Map<string, { x: number; y: number; shown: number; hits: number; coordsValid: boolean }>();
	for (const r of rows) {
		const cur = byPoint.get(r.pointId!) ?? { x: r.xDeg, y: r.yDeg, shown: 0, hits: 0, coordsValid: true };
		if (Math.abs(cur.x - r.xDeg) > 1e-9 || Math.abs(cur.y - r.yDeg) > 1e-9) cur.coordsValid = false;
		cur.shown++;
		if (r.responseMs !== null) cur.hits++;
		byPoint.set(r.pointId!, cur);
	}
	const complete = expected.every((e) => byPoint.has(e.id) && byPoint.get(e.id)!.shown === g.presentations_per_point);
	const knownIds = [...byPoint.keys()].every((id) => expectedById.has(id));
	// GrossPhase mirrors x for OS. All rows must agree on one frame; accepting a mixture would allow
	// malformed coordinates to create an artificial region.
	const frameMatches = (mirror: boolean) => expected.every((e) => {
		const p = byPoint.get(e.id);
		return !!p && Math.abs(p.x - (mirror ? -e.x : e.x)) <= 1e-9 && Math.abs(p.y - e.y) <= 1e-9;
	});
	const validGeometry = [...byPoint.values()].every((p) => p.coordsValid) && (frameMatches(false) || frameMatches(true));
	const pts = expected.map((e) => {
		const p = byPoint.get(e.id);
		return {
			x: p?.x ?? e.x,
			y: p?.y ?? e.y,
			seen: !!p && p.shown === g.presentations_per_point && p.hits === p.shown,
			missed: !!p && p.shown === g.presentations_per_point && p.hits === 0
		};
	});
	const seen = pts.filter((p) => p.seen).length;
	const total = expected.length;
	const verdict = (status: GrossFieldStatus, region: GrossRegion | null = null): GrossAnalysis => ({ status, region, seen, total });
	if (!complete || !knownIds || !validGeometry) return verdict('no_signal');
	if (fpCount >= g.fp_min_count && fpFraction > g.fp_max_fraction) return verdict('no_signal'); // presses carry no spatial information
	if (seen >= g.understood_min_seen) return verdict('task_not_understood');
	type P = { x: number; y: number; seen: boolean; missed: boolean };
	const pointOutcomes = expected.map((e) => {
		const p = byPoint.get(e.id)!;
		return { x: p.x, y: p.y, seen: p.hits === p.shown, missed: p.hits === 0 };
	});
	// Keep partial repeats neutral. They are neither a confirmed hit nor a confirmed miss, but complete
	// 0/N and N/N points around them may still support a coherent region.
	const usablePts = pointOutcomes;
	const missedIn = (pred: (p: P) => boolean) => usablePts.filter((p) => pred(p) && p.missed).length;
	const seenIn = (pred: (p: P) => boolean) => usablePts.filter((p) => pred(p) && p.seen).length;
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
 * hemifield are significant even without a cluster or three scattered points elsewhere. It applies to every
 * tested point inside the radius, so on the plain 24-2 it covers the twelve standard points inside 10 degrees
 * (six per hemifield) as well as the custom central supplement (owner decision 2026-09-12, protocol 1.6.0).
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
	/** Point geometry, needed for the central-10-degree and connected-absolute rules; omit to skip them. */
	points?: readonly EyePoint[];
}

/**
 * Tier assignment. Pattern rules first (cluster, >= 7 non-normal, >= 3 absolute or 2 connected absolute -> RED; 3-6 non-normal or 1-2
 * absolute -> AMBER), then the reliability overlay:
 * - false positives failed: the response pattern is not trustworthy -> RETEST (config flag);
 * - false positives AND false negatives both failed: the presses carry no information -> RETEST (config flag);
 * - false negatives failed: the misses are untrustworthy, so RED stands only when a cluster contains an absolute
 *   point, and any other non-normal pattern becomes RETEST rather than a referral (config flag);
 * - any other reliability failure: AMBER when >= 2 non-normal points, else RETEST (as specified).
 */
export function assignTier(input: TierInput, cfg: ConfigBundle = DEFAULT_CONFIG): Tier {
	const reasons = input.reasons ?? [];
	const fpFail = reasons.includes('false_positives');
	const fnFail = reasons.includes('false_negatives');
	const tierConfig = cfg.protocol.tier;
	// A failed blank-catch index makes the whole response pattern unreliable, including a coarse gross
	// recheck. Do this before the gross severe-loss shortcut so random pressing cannot create a RED result.
	if (tierConfig.fp_failure_requires_retest && fpFail) return 'RETEST';
	if (input.abortReason === 'demo_failed') return input.grossField === 'severe_loss' ? 'RED' : 'RETEST';
	// An explicit gross recheck has the same limited interpretation as the post-demo gross check. Seeing
	// coarse spots cannot establish a normal standard field, so it can only confirm severe loss or remain
	// unresolved.
	const grossRecheck = 'gross_recheck';
	if (input.abortReason === grossRecheck) return input.grossField === 'severe_loss' ? 'RED' : 'RETEST';
	// Any other abort (operator, fullscreen lost, error) leaves the field incompletely tested: RETEST.
	if (input.abortReason) return 'RETEST';
	const t = cfg.protocol.tier;
	if (reasons.includes('incomplete_test') || reasons.includes('anchor_unreliable') || reasons.includes('insufficient_catch_trials')) return 'RETEST';
	if (t.unusable_when_fp_and_fn_fail && fpFail && fnFail) return 'RETEST';
	const counted = countablePoints(input.results, cfg);
	const nonNormal = counted.filter((r) => r.classification === 'relative' || r.classification === 'absolute').length;
	const absolute = counted.filter((r) => r.classification === 'absolute').length;
	const patternRed = (!!input.points && connectedAbsolute(counted, input.points, cfg).length > 0) || input.clusters.length > 0 || nonNormal >= t.red_non_normal_min || absolute >= t.red_absolute_min;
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

export const TIER_ACTION: Record<Tier, string> = en.clinical.action;

/** Action sentence as a translation key, with the gross-field wording when the demonstration failed. */
export function actionMessage(tier: Tier, abortReason: AbortReason | null, grossField: GrossFieldStatus | null, anchorStatus?: AnchorStatus | null): Message {
	const severe = grossField === 'severe_loss';
	if (abortReason === 'demo_failed') {
		if (severe && tier === 'RED') return { key: 'clinical.action_detail.demo_severe' };
		return { key: severe ? 'clinical.action_detail.demo_unreliable' : 'clinical.action_detail.demo_repeat' };
	}
	if (abortReason === 'gross_recheck') return { key: tier === 'RED' ? 'clinical.action_detail.recheck_severe' : 'clinical.action_detail.recheck_repeat' };
	if (abortReason) return { key: 'clinical.action_detail.not_completed', terms: { reason: abortReason } };
	// A persistently high anchor (high on the repeat as well) means the field was screened near the panel's
	// maximum: a GREEN then says only that dense loss was not found.
	if (tier === 'GREEN' && anchorStatus === 'high') return { key: 'clinical.action_detail.green_anchor_high' };
	return { key: `clinical.action.${tier}` };
}

/** English action sentence (PDF report). */
export function actionSentence(...args: Parameters<typeof actionMessage>): string {
	return englishText([actionMessage(...args)]);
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
	const reliability = assessTestReliability(reliabilityCounts(presentations), ctx.pauses, { points, anchorStatus: ctx.anchorStatus, abortReason: ctx.abortReason }, cfg);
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
