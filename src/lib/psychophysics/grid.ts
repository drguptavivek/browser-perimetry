/**
 * 24-2 grid: 54 points (52 on a 6-degree lattice offset 3 degrees from the meridians, plus two nasal points at 27 degrees).
 * Canonical coordinates live in grid_24-2.json in the OD frame (+x temporal). The left eye is the mirror image.
 * Point IDs are anatomical: the same ID refers to the mirrored location in the fellow eye.
 */
import type { Eye, EyePoint, GridPoint, GridVariant, Hemifield, Quadrant } from './types';
import type { GridConfig } from './config';
import { DEFAULT_CONFIG } from './config';
import { fitsOnScreen, type ScreenGeometry } from './geometry';

export function quadrantOf(x: number, y: number): Quadrant {
	if (y > 0) return x < 0 ? 'UL' : 'UR';
	return x < 0 ? 'LL' : 'LR';
}

export function hemifieldOf(y: number): Hemifield {
	return y > 0 ? 'upper' : 'lower';
}

/** Mirror an OD-frame x coordinate into the screen frame for the requested eye. */
export function eyeX(eye: Eye, xOdFrame: number): number {
	return eye === 'OD' ? xOdFrame : -xOdFrame;
}

export interface GridOptions {
	/** Include the central supplement points (grid variant 24-2C). */
	central?: boolean;
}

export function isSupplementPoint(id: string): boolean {
	return id.startsWith('C');
}

export function gridForEye(eye: Eye, grid: GridConfig = DEFAULT_CONFIG.grid, opts: GridOptions = {}): EyePoint[] {
	const base: GridPoint[] = opts.central ? [...grid.points, ...grid.central_supplement.points] : grid.points;
	return base.map((p: GridPoint) => {
		const x = eyeX(eye, p.x);
		return {
			id: p.id,
			x,
			y: p.y,
			eccentricity: Math.hypot(x, p.y),
			quadrant: quadrantOf(x, p.y),
			hemifield: hemifieldOf(p.y)
		};
	});
}

/** Grid for a recorded test, from its stored grid variant. */
export function gridForVariant(eye: Eye, variant: GridVariant, grid: GridConfig = DEFAULT_CONFIG.grid): EyePoint[] {
	const central = variant.startsWith('24-2C') || variant.startsWith('24-2-custom-central');
	return gridForEye(eye, grid, { central });
}

export interface GridFit {
	variant: GridVariant;
	points: EyePoint[];
	omitted: string[];
}

/**
 * Screen-fit rule: drop any point that does not fit on the panel (including the stimulus radius). Never rescale.
 */
export function fitGridToScreen(
	eye: Eye,
	geom: ScreenGeometry,
	stimulusDiameterDeg = DEFAULT_CONFIG.protocol.stimulus_diameter_deg,
	grid: GridConfig = DEFAULT_CONFIG.grid,
	central: boolean = DEFAULT_CONFIG.protocol.central_supplement.enabled
): GridFit {
	const all = gridForEye(eye, grid, { central });
	const margin = stimulusDiameterDeg / 2;
	const points = all.filter((p) => fitsOnScreen(geom, p.x, p.y, margin));
	const omitted = all.filter((p) => !points.includes(p)).map((p) => p.id);
	// The ten-point extension is deliberately named as a custom protocol. Keep accepting the historical
	// 24-2C labels when reading old records, but do not imply manufacturer equivalence for new tests.
	const base = central ? ('24-2-custom-central' as GridVariant) : ('24-2' as GridVariant);
	return { variant: omitted.length ? (`${base}-reduced` as GridVariant) : base, points, omitted };
}

/**
 * IDs of the neighbours of a point among the supplied points: 8-connected on the 6 degree lattice for
 * main-grid pairs; within `connectWithinDeg` (Euclidean) when either point is a central supplement point.
 */
export function neighbourIds(
	point: GridPoint,
	points: readonly GridPoint[],
	spacing = 6,
	connectWithinDeg = DEFAULT_CONFIG.grid.central_supplement.connect_within_deg
): string[] {
	const out: string[] = [];
	for (const q of points) {
		if (q.id === point.id) continue;
		if (isSupplementPoint(point.id) || isSupplementPoint(q.id)) {
			if (Math.hypot(q.x - point.x, q.y - point.y) <= connectWithinDeg + 1e-9) out.push(q.id);
			continue;
		}
		const dx = Math.abs(q.x - point.x);
		const dy = Math.abs(q.y - point.y);
		if (dx <= spacing + 1e-9 && dy <= spacing + 1e-9) out.push(q.id);
	}
	return out;
}

/** Expected blind-spot centre for an eye in screen-frame degrees. */
export function expectedBlindSpot(eye: Eye, grid: GridConfig = DEFAULT_CONFIG.grid): { x: number; y: number } {
	return { x: eyeX(eye, grid.blind_spot_expected.x), y: grid.blind_spot_expected.y };
}

export function blindSpotAdjacentIds(grid: GridConfig = DEFAULT_CONFIG.grid): string[] {
	return grid.blind_spot_adjacent_ids;
}
