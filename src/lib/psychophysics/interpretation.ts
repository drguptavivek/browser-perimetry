/**
 * Plain-language pattern description for the report. Everything here is phrased as "consistent with":
 * a suprathreshold screen cannot diagnose, but it can say where the loss sits and which classical pattern
 * it resembles, which is what a referring technician and the receiving clinician want to read first.
 * Sides are given in visual-field terms for the tested eye (nasal / temporal, superior / inferior).
 */
import { DEFAULT_CONFIG, type ConfigBundle } from './config';
import { analyseGrossField, connectedAbsolute, countablePoints, type GrossRegion, type GrossRowLike } from './classification';
import { englishText, type Message } from './messages';
import type { AnchorStatus, Cluster, Eye, EyePoint, PointResult } from './types';

/** Pattern plus its sentences as translation keys; `interpretField` adds the English `summary`. */
type Draft = Omit<Interpretation, 'summary'>;

export interface Interpretation {
	/** The summary as translatable sentences (`clinical.*` keys), for the UI's current language. */
	messages: Message[];
	/** One or two short sentences for the report. */
	summary: string;
	/** Machine-readable pattern label. */
	pattern:
		| 'normal'
		| 'connected_absolute'
		| 'scattered'
		| 'paracentral'
		| 'nasal_step'
		| 'arcuate'
		| 'hemianopic'
		| 'quadrantanopic'
		| 'altitudinal'
		| 'peripheral'
		| 'central_island'
		| 'diffuse'
		| 'gross_hemianopic'
		| 'gross_altitudinal'
		| 'gross_quadrantanopic'
		| 'gross_peripheral'
		| 'gross_central_island'
		| 'not_interpretable';
}

const side = (eye: Eye, screenSide: 'left' | 'right'): 'nasal' | 'temporal' => {
	// For the right eye the temporal field is on the right of the screen.
	const temporalOnRight = eye === 'OD';
	return (screenSide === 'right') === temporalOnRight ? 'temporal' : 'nasal';
};

function describeGrossRegion(region: GrossRegion, eye: Eye): Draft {
	switch (region) {
		case 'left_half':
		case 'right_half': {
			const s = side(eye, region === 'left_half' ? 'left' : 'right');
			return { pattern: 'gross_hemianopic', messages: [{ key: 'clinical.interpret.gross_hemianopic', terms: { missed: s, seen: s === 'nasal' ? 'temporal' : 'nasal' } }] };
		}
		case 'upper_half':
		case 'lower_half': {
			const v = region === 'upper_half' ? 'superior' : 'inferior';
			return { pattern: 'gross_altitudinal', messages: [{ key: 'clinical.interpret.gross_altitudinal', terms: { missed: v, seen: v === 'superior' ? 'inferior' : 'superior' } }] };
		}
		case 'quadrant_UL':
		case 'quadrant_UR':
		case 'quadrant_LL':
		case 'quadrant_LR': {
			const v = region.endsWith('UL') || region.endsWith('UR') ? 'superior' : 'inferior';
			const h = side(eye, region.endsWith('L') ? 'left' : 'right');
			return { pattern: 'gross_quadrantanopic', messages: [{ key: 'clinical.interpret.gross_quadrantanopic', terms: { v, h } }] };
		}
		case 'outer_ring':
			return { pattern: 'gross_peripheral', messages: [{ key: 'clinical.interpret.gross_peripheral' }] };
		case 'central_island_only':
			return { pattern: 'gross_central_island', messages: [{ key: 'clinical.interpret.gross_central_island' }] };
	}
}

/**
 * Interpretation for a completed or a gross-check-only test. `points` must be the eye's grid (for
 * eccentricity and hemifield), `results` the point results, `clusters` from findClusters.
 */
export function interpretField(...input: Parameters<typeof draftInterpretation>): Interpretation {
	const draft = draftInterpretation(...input);
	return { ...draft, summary: englishText(draft.messages) };
}

function draftInterpretation(
	args: {
		eye: Eye;
		points: readonly EyePoint[];
		results: readonly PointResult[];
		clusters: readonly Cluster[];
		presentations: readonly GrossRowLike[];
		abortReason: string | null;
		/** Final anchor status; `high` adds the near-maximum-brightness caveat. */
		anchorStatus?: AnchorStatus | null;
	},
	cfg: ConfigBundle = DEFAULT_CONFIG
): Draft {
	const { eye, points, results, clusters, presentations, abortReason, anchorStatus } = args;
	if (abortReason === 'demo_failed' || abortReason === 'gross_recheck') {
		const intro: Message = { key: abortReason === 'gross_recheck' ? 'clinical.interpret.intro_recheck' : 'clinical.interpret.intro_gross' };
		const g = analyseGrossField(presentations, cfg);
		if (!g) return { pattern: 'not_interpretable', messages: [{ key: 'clinical.interpret.no_gross_evidence' }] };
		const params = { seen: g.seen, total: g.total };
		if (g.status === 'severe_loss' && g.region) {
			const d = describeGrossRegion(g.region, eye);
			return { pattern: d.pattern, messages: [intro, ...d.messages, { key: 'clinical.interpret.gross_counts', params }] };
		}
		if (g.status === 'task_not_understood') return { pattern: 'not_interpretable', messages: [intro, { key: 'clinical.interpret.gross_task', params }] };
		return { pattern: 'not_interpretable', messages: [intro, { key: 'clinical.interpret.gross_no_pattern', params }] };
	}
	if (abortReason) return { pattern: 'not_interpretable', messages: [{ key: 'clinical.interpret.not_completed' }] };
	const base = interpretTested(eye, points, results, clusters, cfg);
	if (anchorStatus === 'high' && base.pattern !== 'not_interpretable') return { ...base, messages: [...base.messages, { key: 'clinical.interpret.anchor_high' }] };
	return base;
}

/** Pattern description for a completed main test. */
function interpretTested(eye: Eye, points: readonly EyePoint[], results: readonly PointResult[], clusters: readonly Cluster[], cfg: ConfigBundle): Draft {
	const byId = new Map(points.map((p) => [p.id, p]));
	const counted = countablePoints(results, cfg);
	const defects = counted.filter((r) => r.classification === 'relative' || r.classification === 'absolute').map((r) => byId.get(r.pointId)!).filter(Boolean);
	const tested = counted.filter((r) => r.classification !== 'untested').length;
	if (tested === 0) return { pattern: 'not_interpretable', messages: [{ key: 'clinical.interpret.none_tested' }] };
	if (defects.length === 0) return { pattern: 'normal', messages: [{ key: 'clinical.interpret.normal' }] };

	const n = defects.length;
	const left = defects.filter((p) => p.x < 0).length;
	const right = n - left;
	const upper = defects.filter((p) => p.y > 0).length;
	const lower = n - upper;
	const central = defects.filter((p) => p.eccentricity <= 10).length;
	const peripheral = defects.filter((p) => p.eccentricity >= 21).length;
	const largest = clusters.reduce<Cluster | null>((best, c) => (!best || c.pointIds.length > best.pointIds.length ? c : best), null);
	const frac = (a: number) => a / n;

	// Meridian-respecting patterns need a dense defect on one side (most of that region's points) and almost
	// nothing on the other; a curved band inside one quadrant is arcuate, not quadrantanopic.
	const testedPts = counted.filter((r) => r.classification !== 'untested').map((r) => byId.get(r.pointId)!).filter(Boolean);
	const density = (pred: (p: EyePoint) => boolean): number => {
		const region = testedPts.filter(pred).length;
		return region ? defects.filter(pred).length / region : 0;
	};
	const absoluteFrac = counted.filter((r) => r.classification === 'absolute').length / n;
	if (n >= 6 && Math.min(left, right) <= 1 && upper > 0 && lower > 0 && density((p) => (right > left ? p.x > 0 : p.x < 0)) >= 0.6) {
		const s = side(eye, right > left ? 'right' : 'left');
		return { pattern: 'hemianopic', messages: [{ key: 'clinical.interpret.hemianopic', params: { n }, terms: { s } }] };
	}
	if (n >= 5 && Math.min(left, right) <= 1 && (upper === 0 || lower === 0)) {
		const qx = right > left ? 1 : -1;
		const qy = upper > lower ? 1 : -1;
		if (density((p) => Math.sign(p.x) === qx && Math.sign(p.y) === qy) >= 0.7 && absoluteFrac >= 0.5) {
			const v = upper > lower ? 'superior' : 'inferior';
			const s = side(eye, right > left ? 'right' : 'left');
			return { pattern: 'quadrantanopic', messages: [{ key: 'clinical.interpret.quadrantanopic', params: { n }, terms: { v, s } }] };
		}
	}
	if (n >= 6 && (upper === 0 || lower === 0) && left > 0 && right > 0 && density((p) => (upper > lower ? p.y > 0 : p.y < 0)) >= 0.6) {
		const v = upper > lower ? 'superior' : 'inferior';
		return { pattern: 'altitudinal', messages: [{ key: 'clinical.interpret.altitudinal', params: { n }, terms: { v } }] };
	}
	if (frac(peripheral) >= 0.8 && n >= 6 && central === 0) {
		return { pattern: 'peripheral', messages: [{ key: 'clinical.interpret.peripheral', params: { n } }] };
	}
	const normalCentral = counted.filter((r) => r.classification === 'normal' && (byId.get(r.pointId)?.eccentricity ?? 99) <= 6).length;
	if (n >= 20 && normalCentral >= 3 && central <= 2) {
		return { pattern: 'central_island', messages: [{ key: 'clinical.interpret.central_island' }] };
	}
	if (largest && largest.pointIds.length >= 3) {
		const members = largest.pointIds.map((id) => byId.get(id)!).filter(Boolean);
		const hemi = largest.hemifield === 'upper' ? 'superior' : 'inferior';
		const nasalCount = members.filter((p) => side(eye, p.x < 0 ? 'left' : 'right') === 'nasal').length;
		const nearMeridian = members.filter((p) => Math.abs(p.y) <= 9).length;
		const inCentre = members.filter((p) => p.eccentricity <= 10).length;
		if (inCentre === members.length) {
			return { pattern: 'paracentral', messages: [{ key: 'clinical.interpret.paracentral', params: { n: members.length }, terms: { v: hemi } }] };
		}
		if (nasalCount === members.length && nearMeridian === members.length && members.every((p) => p.eccentricity >= 15)) {
			return { pattern: 'nasal_step', messages: [{ key: 'clinical.interpret.nasal_step', params: { n: members.length }, terms: { v: hemi } }] };
		}
		const others = clusters.length - 1;
		const key = `clinical.interpret.arcuate${others === 0 ? '' : others === 1 ? '_plus_one' : '_plus_many'}`;
		return { pattern: 'arcuate', messages: [{ key, params: { n: members.length, others }, terms: { v: hemi, s: nasalCount >= members.length / 2 ? 'nasal' : 'temporal' } }] };
	}
	if (n >= 6) return { pattern: 'diffuse', messages: [{ key: 'clinical.interpret.diffuse', params: { n } }] };
	const [pair] = connectedAbsolute(counted, points, cfg);
	if (pair) return { pattern: 'connected_absolute', messages: [{ key: 'clinical.interpret.connected_absolute', params: { n }, terms: { v: pair.hemifield === 'upper' ? 'superior' : 'inferior' } }] };
	return { pattern: 'scattered', messages: [{ key: n > 1 ? 'clinical.interpret.scattered' : 'clinical.interpret.scattered_one', params: { n, central } }] };
}
