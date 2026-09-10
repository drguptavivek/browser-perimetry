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

export type FieldName = 'normal' | 'arcuate' | 'nasal_step' | 'hemianopia' | 'generalised_depression' | 'random_noise';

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
		expectedTiers: ['RED', 'AMBER'],
		description:
			'Uniform 0.5 log unit depression. The foveal anchor absorbs the loss at the centre, but the 0.06 log/deg hill plus the 0.6 margin exceeds the device range (C_max = 9) beyond ~14 deg, so peripheral points come out relative/absolute and the test is marked range_limited.'
	}
};

export function randomNoiseField(rng: Rng, sd = 0.1): SyntheticField {
	const m = new Map<string, number>();
	for (const p of odPoints) {
		const u = Math.max(rng.next(), 1e-12);
		m.set(p.id, sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next()));
	}
	return { name: 'random_noise', elevation: m, uniform: 0, expectedTiers: ['GREEN', 'AMBER'], description: `Normal hill with random per-point threshold jitter (sd ${sd} log). Peripheral points sit within ~0.15 log of C_max, so jitter above ~0.15 log produces relative points.` };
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
	for (const p of gridForEye(opts.eye, cfg.grid)) {
		const e = field.elevation.get(p.id) ?? 0;
		byPoint.set(p.id, e === Infinity ? Infinity : fovealLog + hillDelta(p.eccentricity, opts.ageYears, cfg) + e);
	}
	return { byPoint, fovealLog };
}
