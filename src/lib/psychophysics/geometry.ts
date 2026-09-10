/**
 * Screen geometry. Nothing here trusts reported pixel dimensions to be physical:
 * physical size comes from the operator-entered diagonal; pixel density follows.
 */
import { VIEWING_DISTANCE_MM } from './config';

export interface ScreenSpec {
	/** Operator-entered physical diagonal in inches. */
	diagonalIn: number;
	/** CSS pixel dimensions of the display viewport (screen.width / screen.height). */
	cssWidth: number;
	cssHeight: number;
	/** devicePixelRatio, logged for telemetry; geometry works in CSS px. */
	dpr: number;
}

export interface ScreenGeometry extends ScreenSpec {
	widthMm: number;
	heightMm: number;
	/** CSS pixels per millimetre (assumes square pixels). */
	pxPerMm: number;
	/** Largest half-angle (deg) the panel can show horizontally / vertically at the viewing distance. */
	maxHalfAngleX: number;
	maxHalfAngleY: number;
	viewingDistanceMm: number;
	centerPx: { x: number; y: number };
}

const DEG = Math.PI / 180;
export const degToRad = (d: number): number => d * DEG;
export const radToDeg = (r: number): number => r / DEG;

export function computeGeometry(spec: ScreenSpec, viewingDistanceMm = VIEWING_DISTANCE_MM): ScreenGeometry {
	if (!(spec.diagonalIn > 0) || !(spec.cssWidth > 0) || !(spec.cssHeight > 0)) {
		throw new Error('Screen spec must have positive diagonal and dimensions');
	}
	const diagMm = spec.diagonalIn * 25.4;
	const diagPx = Math.hypot(spec.cssWidth, spec.cssHeight);
	const pxPerMm = diagPx / diagMm;
	const widthMm = spec.cssWidth / pxPerMm;
	const heightMm = spec.cssHeight / pxPerMm;
	return {
		...spec,
		widthMm,
		heightMm,
		pxPerMm,
		maxHalfAngleX: radToDeg(Math.atan(widthMm / 2 / viewingDistanceMm)),
		maxHalfAngleY: radToDeg(Math.atan(heightMm / 2 / viewingDistanceMm)),
		viewingDistanceMm,
		centerPx: { x: spec.cssWidth / 2, y: spec.cssHeight / 2 }
	};
}

/** Visual angle (deg) from fixation to screen offset in mm: d * tan(theta), per axis. */
export function degToMm(deg: number, viewingDistanceMm = VIEWING_DISTANCE_MM): number {
	return viewingDistanceMm * Math.tan(degToRad(deg));
}

export function mmToDeg(mm: number, viewingDistanceMm = VIEWING_DISTANCE_MM): number {
	return radToDeg(Math.atan(mm / viewingDistanceMm));
}

/**
 * Convert a visual-field position (deg; +x right, +y up) to CSS pixel coordinates (+y down).
 * x and y are converted independently via d * tan(theta) from the fixation point at screen centre.
 */
export function degToPx(geom: ScreenGeometry, xDeg: number, yDeg: number): { x: number; y: number } {
	return {
		x: geom.centerPx.x + degToMm(xDeg, geom.viewingDistanceMm) * geom.pxPerMm,
		y: geom.centerPx.y - degToMm(yDeg, geom.viewingDistanceMm) * geom.pxPerMm
	};
}

/** Diameter in CSS px of a stimulus of the given angular diameter, centred on the fovea (constant at all eccentricities). */
export function angularDiameterPx(geom: ScreenGeometry, diameterDeg: number): number {
	return 2 * degToMm(diameterDeg / 2, geom.viewingDistanceMm) * geom.pxPerMm;
}

/** True when a point (plus an angular radius margin) lies fully on the panel. */
export function fitsOnScreen(geom: ScreenGeometry, xDeg: number, yDeg: number, marginDeg = 0): boolean {
	return Math.abs(xDeg) + marginDeg <= geom.maxHalfAngleX && Math.abs(yDeg) + marginDeg <= geom.maxHalfAngleY;
}
