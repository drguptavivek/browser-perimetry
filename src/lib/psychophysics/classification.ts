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
 * Gross field check classification (after a failed demonstration). A point is missed only if missed on every
 * presentation. Severe loss requires a dense missed region AND confirmed vision opposite it: one half of the
 * field (vertical or horizontal split) with >= half_missed_min of its 6 points missed while the opposite
 * half has >= opposite_half_seen_min seen, or a whole quadrant missed while >= quadrant_other_seen_min of the
 * other 9 points are seen. Seeing >= understood_min_seen points means the spots were visible and the
 * demonstration failure was about the task. Pressing on more than fp_max_fraction of the blanks means the
 * presses carry no spatial information (at least fp_min_count presses, so one stray press does not void the
 * check). Anything else is no_signal.
 */
export function classifyGrossField(presentations: readonly PresentationRecord[], cfg: ConfigBundle = DEFAULT_CONFIG): GrossFieldStatus | null {
	const rows = presentations.filter((r) => r.kind === 'gross_check' && r.pointId);
	if (rows.length === 0) return null;
	const g = cfg.protocol.gross_field;
	const firstSeq = rows[0].seq;
	const lastSeq = rows[rows.length - 1].seq;
	const blanks = presentations.filter((r) => r.kind === 'fp_catch' && r.seq >= firstSeq && r.seq <= lastSeq);
	const fpCount = blanks.filter((r) => r.responseMs !== null).length;
	const fpFraction = blanks.length ? fpCount / blanks.length : 0;
	const byPoint = new Map<string, { x: number; y: number; seen: boolean }>();
	for (const r of rows) {
		const cur = byPoint.get(r.pointId!) ?? { x: r.xDeg, y: r.yDeg, seen: false };
		if (r.responseMs !== null) cur.seen = true;
		byPoint.set(r.pointId!, cur);
	}
	const pts = [...byPoint.values()];
	const seen = pts.filter((p) => p.seen).length;
	if (seen >= g.understood_min_seen) return 'task_not_understood';
	if (fpCount >= g.fp_min_count && fpFraction > g.fp_max_fraction) return 'no_signal';
	type P = { x: number; y: number; seen: boolean };
	const missedIn = (pred: (p: P) => boolean) => pts.filter((p) => pred(p) && !p.seen).length;
	const seenIn = (pred: (p: P) => boolean) => pts.filter((p) => pred(p) && p.seen).length;
	const halves: [(p: P) => boolean, (p: P) => boolean][] = [
		[(p) => p.x < 0, (p) => p.x > 0],
		[(p) => p.x > 0, (p) => p.x < 0],
		[(p) => p.y > 0, (p) => p.y < 0],
		[(p) => p.y < 0, (p) => p.y > 0]
	];
	for (const [half, opposite] of halves) {
		if (missedIn(half) >= g.half_missed_min && seenIn(opposite) >= g.opposite_half_seen_min) return 'severe_loss';
	}
	const quadrants: ((p: P) => boolean)[] = [(p) => p.x < 0 && p.y > 0, (p) => p.x > 0 && p.y > 0, (p) => p.x < 0 && p.y < 0, (p) => p.x > 0 && p.y < 0];
	for (const q of quadrants) {
		const total = pts.filter(q).length;
		if (total > 0 && missedIn(q) === total && seenIn((p) => !q(p)) >= g.quadrant_other_seen_min) return 'severe_loss';
	}
	return 'no_signal';
}

export interface TierInput {
	results: readonly PointResult[];
	clusters: readonly Cluster[];
	reliable: boolean;
	abortReason: AbortReason | null;
	grossField?: GrossFieldStatus | null;
}

/** Pattern tier ignoring reliability, then the reliability overlay. */
export function assignTier(input: TierInput, cfg: ConfigBundle = DEFAULT_CONFIG): Tier {
	if (input.abortReason === 'demo_failed') return input.grossField === 'severe_loss' ? 'RED' : 'RETEST';
	const t = cfg.protocol.tier;
	const counted = countablePoints(input.results, cfg);
	const nonNormal = counted.filter((r) => r.classification === 'relative' || r.classification === 'absolute').length;
	const absolute = counted.filter((r) => r.classification === 'absolute').length;
	if (input.clusters.length > 0 || nonNormal >= t.red_non_normal_min || absolute >= t.red_absolute_min) return 'RED';
	if (nonNormal >= t.amber_non_normal_min || absolute >= 1) return 'AMBER';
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
	const tier = assignTier({ results: points, clusters, reliable: reliability.reliable, abortReason: ctx.abortReason, grossField }, cfg);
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
