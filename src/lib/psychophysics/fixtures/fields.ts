/**
 * Synthetic visual fields for tests and the simulation harness. Defined in the OD frame (+x temporal),
 * as log10-unit threshold elevations per point id relative to a normal hill of vision.
 * Infinity marks an absolute defect.
 */
import { DEFAULT_CONFIG, type ConfigBundle } from '../config';
import { gridForEye } from '../grid';
import type { Rng } from '../rng';
import { hillDelta } from '../screening';
import type { Eye } from '../types';

export type FieldName =
	| 'normal'
	| 'arcuate'
	| 'nasal_step'
	| 'hemianopia'
	| 'generalised_depression'
	| 'random_noise'
	// glaucoma phenotypes
	| 'early_nasal_step'
	| 'inferior_arcuate'
	| 'paracentral_mvz'
	| 'single_paracentral'
	| 'small_paracentral_scotoma'
	| 'temporal_wedge'
	| 'double_arcuate'
	| 'tunnel'
	| 'central_island'
	| 'concentric_peripheral'
	// neuro-ophthalmic
	| 'hemianopia_left'
	| 'quadrantanopia_superior'
	| 'hemianopia_macular_sparing'
	| 'altitudinal_superior'
	// macular / retinal
	| 'central_scotoma'
	| 'ring_scotoma'
	| 'scattered_retinal'
	// archetypes from Kim et al. 2024 (24-2) and Wang et al. 2020 (10-2) not covered above
	| 'superior_depression_ptosis'
	| 'total_loss'
	| 'superonasal_central'
	| 'inferonasal_central';

export interface SyntheticField {
	name: FieldName;
	/** log10 threshold elevation per point id. */
	elevation: Map<string, number>;
	/** Uniform elevation added everywhere (e.g. generalised depression). */
	uniform: number;
	/** Expected tier(s) for the simulation assertions. */
	expectedTiers: ('RED' | 'AMBER' | 'GREEN' | 'RETEST')[];
	description: string;
}

const odPoints = gridForEye('OD', DEFAULT_CONFIG.grid);
const odAllPoints = gridForEye('OD', DEFAULT_CONFIG.grid, { central: true });
const idAt = (x: number, y: number): string => {
	const p = odPoints.find((q) => q.x === x && q.y === y);
	if (!p) throw new Error(`no 24-2 point at (${x}, ${y})`);
	return p.id;
};

function elev(entries: [number, number, number][]): Map<string, number> {
	const m = new Map<string, number>();
	for (const [x, y, e] of entries) m.set(idAt(x, y), e);
	return m;
}

const pointsWhere = (pred: (x: number, y: number) => boolean, e: number): Map<string, number> =>
	new Map(odPoints.filter((p) => pred(p.x, p.y)).map((p) => [p.id, e]));
const merge = (...maps: Map<string, number>[]): Map<string, number> => {
	const out = new Map<string, number>();
	for (const m of maps) for (const [k, v] of m) out.set(k, Math.max(out.get(k) ?? -Infinity, v));
	return out;
};

export const FIELDS: Record<Exclude<FieldName, 'random_noise'>, SyntheticField> = {
	normal: { name: 'normal', elevation: new Map(), uniform: 0, expectedTiers: ['GREEN'], description: 'Healthy field following the age-corrected hill of vision.' },
	arcuate: {
		name: 'arcuate',
		// Superior arcuate (Bjerrum) scotoma: nasal step origin sweeping over fixation in the superior hemifield.
		elevation: elev([
			[-21, 3, 1.2], [-21, 9, 1.5], [-15, 9, Infinity], [-15, 15, Infinity], [-9, 15, 1.4], [-3, 15, 1.2], [3, 15, 1.0], [-9, 9, 1.0]
		]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Superior arcuate scotoma with two absolute points; 8 connected defective points in the upper hemifield.'
	},
	nasal_step: {
		name: 'nasal_step',
		// Inferior nasal step: 3 connected relative/absolute points along the horizontal meridian.
		elevation: elev([[-27, -3, 1.3], [-21, -3, Infinity], [-21, -9, 1.1]]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Inferior nasal step: three 8-connected defective points in the lower hemifield (cluster -> RED).'
	},
	hemianopia: {
		name: 'hemianopia',
		elevation: new Map(odPoints.filter((p) => p.x > 0).map((p) => [p.id, Infinity])),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Complete temporal hemianopia respecting the vertical meridian (OD frame).'
	},
	generalised_depression: {
		name: 'generalised_depression',
		elevation: new Map(),
		uniform: 0.5,
		expectedTiers: ['GREEN'],
		description:
			'Uniform 0.5 log unit depression (media opacity). The foveal anchor absorbs it, so the field screens GREEN and the raised C_f is the only signal; with hill table 1.0.0 this fixture saturated the device range peripherally and came out RED with range_limited.'
	},

	// ---- Glaucoma phenotypes. Patterns follow the classical descriptions (Bjerrum arcuate, Roenne nasal step,
	// temporal wedge, tunnel) and the macular vulnerability zone of Hood et al. (2013), which maps the
	// inferotemporal disc to a superior paracentral field defect close to fixation. The unsupervised
	// "archetype" decompositions of 24-2 fields (Elze et al. 2015; Wang et al. 2019) recover the same families:
	// superior/inferior partial arcuate, nasal step, altitudinal, temporal wedge, central, concentric, near-total.
	early_nasal_step: {
		name: 'early_nasal_step',
		elevation: elev([[-15, 3, 0.7], [-15, 9, 0.7]]),
		uniform: 0,
		expectedTiers: ['GREEN', 'AMBER'],
		description:
			'Two-point superior nasal defect at 15 deg, 0.7 log elevation. Below the 3-point cluster and 3-point AMBER thresholds: screening is expected to pass it (an accepted miss). Note that at 21-27 deg nasal even a 0.2 log loss exceeds the device range under the placeholder hill table, so a "subtle" far-nasal step is not subtle on this device.'
	},
	inferior_arcuate: {
		name: 'inferior_arcuate',
		elevation: elev([[-21, -3, 1.2], [-21, -9, 1.5], [-15, -9, Infinity], [-15, -15, Infinity], [-9, -15, 1.4], [-3, -15, 1.2], [3, -15, 1.0], [-9, -9, 1.0]]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Inferior arcuate scotoma (mirror of the superior fixture).'
	},
	paracentral_mvz: {
		name: 'paracentral_mvz',
		elevation: elev([[-3, 3, Infinity], [3, 3, 1.2], [-3, 9, 1.0]]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Superior paracentral defect in the macular vulnerability zone (Hood 2013): three connected points hugging fixation, one absolute.'
	},
	single_paracentral: {
		name: 'single_paracentral',
		elevation: new Map([[idAt(-3, 3), Infinity], ['C02', 0], ['C04', 0]]),
		uniform: 0,
		expectedTiers: ['AMBER'],
		description: 'A single absolute paracentral point with the adjacent central supplement points explicitly normal: the one-absolute AMBER rule.'
	},
	small_paracentral_scotoma: {
		name: 'small_paracentral_scotoma',
		elevation: elev([[-3, 3, Infinity]]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'A ~4 deg paracentral scotoma: absolute at (-3, 3) and, by proximity, at the supplement points (-1, 5) and (-5, 1). Resolved as a 3-point cluster (RED) with the central supplement; only a single absolute point (AMBER) on the plain 24-2 grid.'
	},
	temporal_wedge: {
		name: 'temporal_wedge',
		elevation: elev([[21, 3, 1.1], [21, 9, 1.0], [15, 9, 0.9], [21, -3, 1.0]]),
		uniform: 0,
		expectedTiers: ['RED', 'AMBER'],
		description: 'Temporal wedge (nasal disc sector): three connected points in the upper hemifield plus one below the meridian.'
	},
	double_arcuate: {
		name: 'double_arcuate',
		elevation: merge(
			elev([[-21, 3, 1.2], [-21, 9, 1.5], [-15, 9, Infinity], [-15, 15, Infinity], [-9, 15, 1.4], [-3, 15, 1.2], [3, 15, 1.0], [-9, 9, 1.0]]),
			elev([[-21, -3, 1.2], [-21, -9, 1.5], [-15, -9, Infinity], [-15, -15, Infinity], [-9, -15, 1.4], [-3, -15, 1.2], [3, -15, 1.0], [-9, -9, 1.0]])
		),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Double arcuate (ring) scotoma with a spared central and temporal field: moderate glaucoma.'
	},
	tunnel: {
		name: 'tunnel',
		elevation: merge(pointsWhere((x, y) => Math.hypot(x, y) > 13, Infinity), pointsWhere((x, y) => Math.hypot(x, y) > 9 && Math.hypot(x, y) <= 13, 1.0)),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Advanced glaucoma: absolute loss beyond 13 deg, relative loss 9 to 13 deg, central 9 deg spared.'
	},
	central_island: {
		name: 'central_island',
		elevation: pointsWhere((x, y) => !(Math.abs(x) === 3 && Math.abs(y) === 3), Infinity),
		uniform: 0.3,
		expectedTiers: ['RED'],
		description: 'End-stage: only the four central points survive, with a 0.3 log general depression. The first demonstration attempt (mid-eccentricity spots) will fail; the second, at the four central points, can pass.'
	},
	concentric_peripheral: {
		name: 'concentric_peripheral',
		elevation: merge(pointsWhere((x, y) => Math.hypot(x, y) >= 21, Infinity), pointsWhere((x, y) => Math.hypot(x, y) >= 15 && Math.hypot(x, y) < 21, 0.8)),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Concentric peripheral loss (archetype "peripheral rim"): outer ring absolute, next ring relative.'
	},

	// ---- Neuro-ophthalmic. Homonymous defects respect the vertical meridian; the hemianopia fixture above is
	// the right homonymous case for OD (temporal field).
	hemianopia_left: {
		name: 'hemianopia_left',
		elevation: pointsWhere((x) => x < 0, Infinity),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Left homonymous hemianopia (nasal field of OD), including the nasal 27 deg points.'
	},
	quadrantanopia_superior: {
		name: 'quadrantanopia_superior',
		elevation: pointsWhere((x, y) => x > 0 && y > 0, Infinity),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Right superior homonymous quadrantanopia (temporal lobe lesion).'
	},
	hemianopia_macular_sparing: {
		name: 'hemianopia_macular_sparing',
		elevation: pointsWhere((x, y) => x > 0 && !(x === 3 && Math.abs(y) === 3), Infinity),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Right homonymous hemianopia sparing the central 5 deg (occipital lesion).'
	},
	altitudinal_superior: {
		name: 'altitudinal_superior',
		elevation: pointsWhere((_x, y) => y > 0, Infinity),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Superior altitudinal defect respecting the horizontal meridian (e.g. inferior NAION).'
	},

	// ---- Macular and retinal.
	central_scotoma: {
		name: 'central_scotoma',
		elevation: merge(pointsWhere((x, y) => Math.abs(x) === 3 && Math.abs(y) === 3, Infinity), elev([[-9, 3, 0.8], [9, 3, 0.8], [-9, -3, 0.8], [9, -3, 0.8], [-3, 9, 0.8], [3, 9, 0.8], [-3, -9, 0.8], [3, -9, 0.8]])),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Central scotoma (advanced AMD / macular dystrophy). The foveal anchor cannot be measured: expect anchor = unreliable and fallback C_f. Fixation is eccentric in reality; the fixture keeps the fovea at centre.'
	},
	ring_scotoma: {
		name: 'ring_scotoma',
		elevation: pointsWhere((x, y) => Math.hypot(x, y) >= 12 && Math.hypot(x, y) <= 22, Infinity),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Mid-peripheral ring scotoma (retinitis pigmentosa) with spared centre and far periphery.'
	},
	scattered_retinal: {
		name: 'scattered_retinal',
		elevation: elev([[-9, 15, 0.9], [21, -9, 0.9], [3, -21, 0.9], [-21, -3, 0.9], [15, 9, 0.9]]),
		uniform: 0,
		expectedTiers: ['AMBER', 'RED'],
		description: 'Five scattered relative points (diabetic retinopathy / laser scars): the 3-6 non-normal AMBER rule.'
	},

	// ---- Archetypes from the 24-2 archetypal analysis of Kim et al. (PLOS ONE 2024, 16 archetypes: normal, four
	// superior and four inferior hemifield defects including superior altitudinal, double arcuate, temporal
	// wedge, ring scotoma, total loss, central scotoma, temporal hemianopsia, superior depression) and the
	// 10-2 central archetypes of Wang et al. (Ophthalmology 2020, 17 archetypes: superonasal, inferonasal and
	// extended inferonasal loss were the strongest predictors of central worsening).
	superior_depression_ptosis: {
		name: 'superior_depression_ptosis',
		elevation: pointsWhere((_x, y) => y > 0, 0.5),
		uniform: 0,
		expectedTiers: ['RED', 'AMBER', 'GREEN'],
		description: 'Uniform 0.5 log depression of the superior hemifield (Kim 2024 AT16, associated with ptosis). Not glaucoma; a known false-positive source for any field test.'
	},
	total_loss: {
		name: 'total_loss',
		elevation: pointsWhere(() => true, Infinity),
		uniform: 0,
		expectedTiers: ['RETEST'],
		description: 'Total loss (Kim 2024 AT13). The demonstration fails and the gross check sees nothing, so the tool cannot separate this from a non-responder: RETEST with the same-day repeat / refer instruction. Documented limitation.'
	},
	superonasal_central: {
		name: 'superonasal_central',
		elevation: elev([[-3, 3, 1.0], [-9, 3, 1.2], [-3, 9, 1.0], [-9, 9, 1.4]]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Superonasal central loss within 10 deg (Wang 2020 archetype 3): four connected relative points in the upper nasal paracentral field.'
	},
	inferonasal_central: {
		name: 'inferonasal_central',
		elevation: elev([[-3, -3, 1.0], [-9, -3, 1.2], [-3, -9, 1.0], [-9, -9, 1.4], [-15, -9, 1.0]]),
		uniform: 0,
		expectedTiers: ['RED'],
		description: 'Extended inferonasal central loss (Wang 2020 archetypes 5/6): five connected relative points in the lower nasal paracentral field.'
	}
};

export const FIELD_FAMILIES: Record<string, FieldName[]> = {
	control: ['normal', 'random_noise', 'generalised_depression'],
	glaucoma: ['early_nasal_step', 'nasal_step', 'arcuate', 'inferior_arcuate', 'paracentral_mvz', 'single_paracentral', 'small_paracentral_scotoma', 'temporal_wedge', 'double_arcuate', 'concentric_peripheral', 'tunnel', 'central_island'],
	neuro: ['hemianopia', 'hemianopia_left', 'quadrantanopia_superior', 'hemianopia_macular_sparing', 'altitudinal_superior'],
	retinal: ['central_scotoma', 'ring_scotoma', 'scattered_retinal'],
	archetypes: ['superonasal_central', 'inferonasal_central', 'superior_depression_ptosis', 'total_loss']
};

export function randomNoiseField(rng: Rng, sd = 0.1): SyntheticField {
	const m = new Map<string, number>();
	for (const p of odPoints) {
		const u = Math.max(rng.next(), 1e-12);
		m.set(p.id, sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next()));
	}
	return { name: 'random_noise', elevation: m, uniform: 0, expectedTiers: ['GREEN', 'AMBER'], description: `Normal hill with random per-point threshold jitter (sd ${sd} log). Peripheral points sit within ~0.15 log of C_max, so jitter above ~0.15 log produces relative points.` };
}

/** Elevation for a central supplement point: that of the nearest main-grid point (fields are keyed by main ids). */
function nearestMainElevation(field: SyntheticField, id: string): number {
	const p = odAllPoints.find((q) => q.id === id);
	if (!p) return 0;
	let best: { d: number; id: string } | null = null;
	for (const q of odPoints) {
		const d = Math.hypot(q.x - p.x, q.y - p.y);
		if (!best || d < best.d) best = { d, id: q.id };
	}
	return best ? (field.elevation.get(best.id) ?? 0) : 0;
}

export interface ThresholdMapOptions {
	eye: Eye;
	ageYears: number;
	/** True foveal threshold contrast. A healthy young adult on a 10 % background is around 0.1. */
	fovealContrast: number;
	cfg?: ConfigBundle;
}

/** Per-point log10 threshold map for an eye, from a synthetic field. Keys are anatomical point ids. */
export function thresholdMap(field: SyntheticField, opts: ThresholdMapOptions): { byPoint: Map<string, number>; fovealLog: number } {
	const cfg = opts.cfg ?? DEFAULT_CONFIG;
	const fovealLog = Math.log10(opts.fovealContrast) + field.uniform;
	const byPoint = new Map<string, number>();
	for (const p of gridForEye(opts.eye, cfg.grid, { central: true })) {
		const e = field.elevation.get(p.id) ?? nearestMainElevation(field, p.id);
		byPoint.set(p.id, e === Infinity ? Infinity : fovealLog + hillDelta(p.eccentricity, opts.ageYears, cfg) + e);
	}
	return { byPoint, fovealLog };
}
