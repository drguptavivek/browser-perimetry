/**
 * Plain-language pattern description for the report. Everything here is phrased as "consistent with":
 * a suprathreshold screen cannot diagnose, but it can say where the loss sits and which classical pattern
 * it resembles, which is what a referring technician and the receiving clinician want to read first.
 * Sides are given in visual-field terms for the tested eye (nasal / temporal, superior / inferior).
 */
import { DEFAULT_CONFIG, type ConfigBundle } from './config';
import { analyseGrossField, countablePoints, type GrossRegion, type GrossRowLike } from './classification';
import type { AnchorStatus, Cluster, Eye, EyePoint, PointResult } from './types';

/** Appended when the anchor stayed high on its repeat: the field was screened near the panel's maximum. */
const ANCHOR_HIGH_CAVEAT =
	'Central sensitivity was reduced (anchor high on repeat), so most locations were screened near the display maximum: moderate loss is not excluded by this result.';

export interface Interpretation {
	/** One or two short sentences for the report. */
	summary: string;
	/** Machine-readable pattern label. */
	pattern:
		| 'normal'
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

function describeGrossRegion(region: GrossRegion, eye: Eye): Interpretation {
	switch (region) {
		case 'left_half':
		case 'right_half': {
			const s = side(eye, region === 'left_half' ? 'left' : 'right');
			return { pattern: 'gross_hemianopic', summary: `Repeated misses in the ${s} half, with consistent responses in the ${s === 'nasal' ? 'temporal' : 'nasal'} half: a pattern suggestive of hemianopic loss.` };
		}
		case 'upper_half':
		case 'lower_half': {
			const v = region === 'upper_half' ? 'superior' : 'inferior';
			return { pattern: 'gross_altitudinal', summary: `Repeated misses in the ${v} half, with consistent responses in the ${v === 'superior' ? 'inferior' : 'superior'} half: a pattern suggestive of altitudinal loss.` };
		}
		case 'quadrant_UL':
		case 'quadrant_UR':
		case 'quadrant_LL':
		case 'quadrant_LR': {
			const v = region.endsWith('UL') || region.endsWith('UR') ? 'superior' : 'inferior';
			const h = side(eye, region.endsWith('L') ? 'left' : 'right');
			return { pattern: 'gross_quadrantanopic', summary: `The ${v} ${h} quadrant was repeatedly missed with consistent responses elsewhere: a quadrantanopic pattern.` };
		}
		case 'outer_ring':
			return { pattern: 'gross_peripheral', summary: 'The outer points were not seen while the central field was: a pattern consistent with peripheral constriction.' };
		case 'central_island_only':
			return { pattern: 'gross_central_island', summary: 'Only the central few degrees were seen: a pattern consistent with severe constriction to a central island.' };
	}
}

const GROSS_INTRO = 'The demonstration failed, so the main test did not run; the gross field check (large maximum-contrast spots) found: ';

/**
 * Interpretation for a completed or a gross-check-only test. `points` must be the eye's grid (for
 * eccentricity and hemifield), `results` the point results, `clusters` from findClusters.
 */
export function interpretField(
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
): Interpretation {
	const { eye, points, results, clusters, presentations, abortReason, anchorStatus } = args;
	if (abortReason === 'demo_failed' || abortReason === 'gross_recheck') {
		const intro = abortReason === 'gross_recheck' ? 'The linked gross recovery check found: ' : GROSS_INTRO;
		const g = analyseGrossField(presentations, cfg);
		if (!g) return { pattern: 'not_interpretable', summary: 'No complete gross field evidence was recorded; the assessment remains unresolved.' };
		if (g.status === 'severe_loss' && g.region) {
			const d = describeGrossRegion(g.region, eye);
			return { pattern: d.pattern, summary: intro + d.summary.charAt(0).toLowerCase() + d.summary.slice(1) + ` (${g.seen} of ${g.total} spots consistently seen.)` };
		}
		if (g.status === 'task_not_understood') return { pattern: 'not_interpretable', summary: intro + `${g.seen} of ${g.total} large spots consistently seen. This demonstrates responses to coarse stimuli, not a normal standard field; the original assessment remains unresolved.` };
		return { pattern: 'not_interpretable', summary: intro + `no usable pattern (${g.seen} of ${g.total} spots consistently seen). Profound loss cannot be excluded. Arrange formal assessment if unresolved after recovery.` };
	}
	if (abortReason) return { pattern: 'not_interpretable', summary: 'The test was not completed, so the field cannot be interpreted.' };
	const base = interpretTested(eye, points, results, clusters, cfg);
	if (anchorStatus === 'high' && base.pattern !== 'not_interpretable') return { ...base, summary: `${base.summary} ${ANCHOR_HIGH_CAVEAT}` };
	return base;
}

/** Pattern description for a completed main test. */
function interpretTested(eye: Eye, points: readonly EyePoint[], results: readonly PointResult[], clusters: readonly Cluster[], cfg: ConfigBundle): Interpretation {
	const byId = new Map(points.map((p) => [p.id, p]));
	const counted = countablePoints(results, cfg);
	const defects = counted.filter((r) => r.classification === 'relative' || r.classification === 'absolute').map((r) => byId.get(r.pointId)!).filter(Boolean);
	const tested = counted.filter((r) => r.classification !== 'untested').length;
	if (tested === 0) return { pattern: 'not_interpretable', summary: 'No points were tested.' };
	if (defects.length === 0) return { pattern: 'normal', summary: 'All tested points were seen at their screening level: no field defect detected at screening sensitivity.' };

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
		return { pattern: 'hemianopic', summary: `${n} defective points confined to the ${s} hemifield, above and below the horizontal meridian: a pattern consistent with a hemianopia respecting the vertical meridian.` };
	}
	if (n >= 5 && Math.min(left, right) <= 1 && (upper === 0 || lower === 0)) {
		const qx = right > left ? 1 : -1;
		const qy = upper > lower ? 1 : -1;
		if (density((p) => Math.sign(p.x) === qx && Math.sign(p.y) === qy) >= 0.7 && absoluteFrac >= 0.5) {
			const v = upper > lower ? 'superior' : 'inferior';
			const s = side(eye, right > left ? 'right' : 'left');
			return { pattern: 'quadrantanopic', summary: `${n} defective points filling the ${v} ${s} quadrant: a quadrantanopic pattern.` };
		}
	}
	if (n >= 6 && (upper === 0 || lower === 0) && left > 0 && right > 0 && density((p) => (upper > lower ? p.y > 0 : p.y < 0)) >= 0.6) {
		const v = upper > lower ? 'superior' : 'inferior';
		return { pattern: 'altitudinal', summary: `${n} defective points confined to the ${v} hemifield across nasal and temporal field: an altitudinal pattern respecting the horizontal meridian.` };
	}
	if (frac(peripheral) >= 0.8 && n >= 6 && central === 0) {
		return { pattern: 'peripheral', summary: `${n} defective points, all in the far periphery with the central field spared: a pattern consistent with peripheral constriction (or with the device's contrast limit at the edge; check the range-limited flag).` };
	}
	const normalCentral = counted.filter((r) => r.classification === 'normal' && (byId.get(r.pointId)?.eccentricity ?? 99) <= 6).length;
	if (n >= 20 && normalCentral >= 3 && central <= 2) {
		return { pattern: 'central_island', summary: `Loss across most of the field with the central few degrees spared: a pattern consistent with severe constriction to a central island.` };
	}
	if (largest && largest.pointIds.length >= 3) {
		const members = largest.pointIds.map((id) => byId.get(id)!).filter(Boolean);
		const hemi = largest.hemifield === 'upper' ? 'superior' : 'inferior';
		const nasalCount = members.filter((p) => side(eye, p.x < 0 ? 'left' : 'right') === 'nasal').length;
		const nearMeridian = members.filter((p) => Math.abs(p.y) <= 9).length;
		const inCentre = members.filter((p) => p.eccentricity <= 10).length;
		if (inCentre === members.length) {
			return { pattern: 'paracentral', summary: `A cluster of ${members.length} defective points within 10 degrees in the ${hemi} field: a paracentral defect; central loss of this kind is significant even when small.` };
		}
		if (nasalCount === members.length && nearMeridian === members.length && members.every((p) => p.eccentricity >= 15)) {
			return { pattern: 'nasal_step', summary: `A cluster of ${members.length} defective points in the ${hemi} nasal periphery along the horizontal meridian: a pattern consistent with a nasal step.` };
		}
		return { pattern: 'arcuate', summary: `A cluster of ${members.length} defective points in the ${hemi} ${nasalCount >= members.length / 2 ? 'nasal' : 'temporal'} field${clusters.length > 1 ? ` (plus ${clusters.length - 1} more cluster${clusters.length > 2 ? 's' : ''})` : ''}: a pattern consistent with arcuate (nerve-fibre-bundle) loss.` };
	}
	if (n >= 6) return { pattern: 'diffuse', summary: `${n} defective points spread across the field without a connected cluster: a diffuse or scattered pattern.` };
	return { pattern: 'scattered', summary: `${n} isolated defective point${n > 1 ? 's' : ''} (${central} within 10 degrees) without a connected cluster.` };
}
