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

/** A rectangle in CSS pixels that the operator confirmed is drawable and visible. */
export interface BoundsPx {
	left: number;
	top: number;
	right: number;
	bottom: number;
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
	/** Calibrated drawable rectangle. When absent, the complete CSS viewport is used. */
	boundsPx?: BoundsPx;
	/** Safety inset from the drawable rectangle (CSS px) that no stimulus may enter; `setup.inner_margin_mm`. */
	safetyMarginPx?: number;
	/** Screen point where the eye's normal intersects the display plane. */
	eyeProjectionPx: { x: number; y: number };
	/** Screen point used as fixation, which may be offset from the eye projection. */
	gazeYawDeg: number;
	centerPx: { x: number; y: number };
}

const DEG = Math.PI / 180;
export const degToRad = (d: number): number => d * DEG;
export const radToDeg = (r: number): number => r / DEG;

export function computeGeometry(spec: ScreenSpec, viewingDistanceMm = VIEWING_DISTANCE_MM): ScreenGeometry {
	if (![spec.diagonalIn, spec.cssWidth, spec.cssHeight, spec.dpr, viewingDistanceMm].every(Number.isFinite) || !(spec.diagonalIn > 0) || !(spec.cssWidth > 0) || !(spec.cssHeight > 0) || !(spec.dpr > 0) || !(viewingDistanceMm > 0)) {
		throw new Error('Screen spec must have positive diagonal and dimensions');
	}
	const diagMm = spec.diagonalIn * 25.4;
	const diagPx = Math.hypot(spec.cssWidth, spec.cssHeight);
	const pxPerMm = diagPx / diagMm;
	const widthMm = spec.cssWidth / pxPerMm;
	const heightMm = spec.cssHeight / pxPerMm;
	const boundsPx = fullBounds(spec.cssWidth, spec.cssHeight);
	const eyeProjectionPx = boundsCentre(boundsPx);
	const base: ScreenGeometry = {
		...spec,
		widthMm,
		heightMm,
		pxPerMm,
		maxHalfAngleX: radToDeg(Math.atan(widthMm / 2 / viewingDistanceMm)),
		maxHalfAngleY: radToDeg(Math.atan(heightMm / 2 / viewingDistanceMm)),
		viewingDistanceMm,
		boundsPx,
		eyeProjectionPx,
		gazeYawDeg: 0,
		centerPx: eyeProjectionPx
	};
	return base;
}

export interface CalibratedGeometrySpec {
	cssWidth: number;
	cssHeight: number;
	dpr: number;
	/** Operator-measured CSS pixels per millimetre from the centred reference line. */
	pxPerMm: number;
	boundsPx: BoundsPx;
}

function fullBounds(cssWidth: number, cssHeight: number): BoundsPx {
	return { left: 0, top: 0, right: cssWidth, bottom: cssHeight };
}

function boundsCentre(bounds: BoundsPx): { x: number; y: number } {
	return { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
}

function validateBounds(bounds: BoundsPx, cssWidth: number, cssHeight: number): void {
	if (![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)) {
		throw new Error('Screen bounds must be finite');
	}
	if (!(bounds.right > bounds.left) || !(bounds.bottom > bounds.top)) {
		throw new Error('Screen bounds must have positive dimensions');
	}
	if (bounds.left < 0 || bounds.top < 0 || bounds.right > cssWidth || bounds.bottom > cssHeight) {
		throw new Error('Screen bounds must lie within the CSS viewport');
	}
}

/**
 * Build geometry from the operator's physical reference-line calibration. The diagonal is derived for
 * compatibility with the existing ScreenSpec telemetry; visual-angle conversion uses the measured
 * pxPerMm directly. Bounds are retained so clipped stimuli cannot be mistaken for patient misses.
 */
export function computeCalibratedGeometry(
	spec: CalibratedGeometrySpec,
	viewingDistanceMm = VIEWING_DISTANCE_MM
): ScreenGeometry {
	if (![spec.cssWidth, spec.cssHeight, spec.dpr, spec.pxPerMm, viewingDistanceMm].every(Number.isFinite) || !(spec.cssWidth > 0) || !(spec.cssHeight > 0) || !(spec.dpr > 0) || !(spec.pxPerMm > 0) || !(viewingDistanceMm > 0)) {
		throw new Error('Calibrated screen spec must have positive dimensions, DPR and scale');
	}
	validateBounds(spec.boundsPx, spec.cssWidth, spec.cssHeight);
	const boundsWidthPx = spec.boundsPx.right - spec.boundsPx.left;
	const boundsHeightPx = spec.boundsPx.bottom - spec.boundsPx.top;
	const widthMm = boundsWidthPx / spec.pxPerMm;
	const heightMm = boundsHeightPx / spec.pxPerMm;
	const diagMm = Math.hypot(widthMm, heightMm);
	const eyeProjectionPx = boundsCentre(spec.boundsPx);
	return {
		diagonalIn: diagMm / 25.4,
		cssWidth: spec.cssWidth,
		cssHeight: spec.cssHeight,
		dpr: spec.dpr,
		widthMm,
		heightMm,
		pxPerMm: spec.pxPerMm,
		maxHalfAngleX: radToDeg(Math.atan(widthMm / 2 / viewingDistanceMm)),
		maxHalfAngleY: radToDeg(Math.atan(heightMm / 2 / viewingDistanceMm)),
		viewingDistanceMm,
		boundsPx: { ...spec.boundsPx },
		eyeProjectionPx,
		gazeYawDeg: 0,
		centerPx: eyeProjectionPx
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
 * With centred gaze this is the usual d*tan(theta) mapping. With an offset fixation, the ray is
 * rotated around the eye normal and intersected with the display plane; it is never approximated by
 * translating the canvas.
 */
export function degToPx(geom: ScreenGeometry, xDeg: number, yDeg: number): { x: number; y: number } {
	const yaw = degToRad(geom.gazeYawDeg ?? 0);
	const x = Math.tan(degToRad(xDeg));
	const y = Math.tan(degToRad(yDeg));
	// Rotate a ray in the eye's local frame around the vertical axis. The denominator matters: a
	// translated canvas would give the wrong result for eccentric points at an off-centre fixation.
	const rayX = Math.sin(yaw) + x * Math.cos(yaw);
	const rayZ = Math.cos(yaw) - x * Math.sin(yaw);
	if (!(rayZ > 0)) return { x: Number.POSITIVE_INFINITY, y: Number.POSITIVE_INFINITY };
	const scaleMm = geom.viewingDistanceMm / rayZ;
	return {
		x: geom.eyeProjectionPx.x + scaleMm * rayX * geom.pxPerMm,
		y: geom.eyeProjectionPx.y - scaleMm * y * geom.pxPerMm
	};
}

/** Diameter in CSS px of a stimulus of the given angular diameter, centred on the fovea (constant at all eccentricities). */
export function angularDiameterPx(geom: ScreenGeometry, diameterDeg: number): number {
	return 2 * degToMm(diameterDeg / 2, geom.viewingDistanceMm) * geom.pxPerMm;
}

/** True when a point (plus an angular radius margin) lies fully on the panel. */
export function fitsOnScreen(geom: ScreenGeometry, xDeg: number, yDeg: number, marginDeg = 0): boolean {
	const bounds = geom.boundsPx ?? fullBounds(geom.cssWidth, geom.cssHeight);
	const point = degToPx(geom, xDeg, yDeg);
	// marginDeg is an angular radius (callers pass half the stimulus diameter); the safety inset keeps the
	// whole spot clear of the calibrated edge even when a corner marker was set a few millimetres inboard.
	const marginPx = degToMm(marginDeg, geom.viewingDistanceMm) * geom.pxPerMm + (geom.safetyMarginPx ?? 0);
	return (
		Number.isFinite(point.x) &&
		Number.isFinite(point.y) &&
		point.x - marginPx >= bounds.left - 1e-9 &&
		point.x + marginPx <= bounds.right + 1e-9 &&
		point.y - marginPx >= bounds.top - 1e-9 &&
		point.y + marginPx <= bounds.bottom + 1e-9
	);
}

/**
 * Return the largest eye-specific yaw, up to `maxYawDeg`, that keeps every required stimulus fully
 * drawable. With `maxYawDeg` 0 (protocol 1.6.0, the vision-centre target) fixation stays centred and the
 * delivered geometry is the same on every panel size.
 */
export function withOptimalFixation(
	geom: ScreenGeometry,
	eye: 'OD' | 'OS',
	requiredPoints: readonly { x: number; y: number; sizeDeg?: number }[],
	defaultSizeDeg = 0,
	maxYawDeg = 80
): ScreenGeometry {
	if (!requiredPoints.length || !(maxYawDeg > 0)) {
		const centred = { ...geom, gazeYawDeg: 0 };
		return { ...centred, centerPx: degToPx(centred, 0, 0) };
	}
	const direction = eye === 'OD' ? -1 : 1;
	const fitsAt = (yaw: number): boolean => {
		const candidate = { ...geom, gazeYawDeg: yaw };
		return requiredPoints.every((point) => fitsOnScreen(candidate, point.x, point.y, (point.sizeDeg ?? defaultSizeDeg) / 2));
	};
	if (!fitsAt(geom.gazeYawDeg ?? 0)) return { ...geom, centerPx: degToPx(geom, 0, 0) };

	// Scan first so a non-monotonic vertical edge cannot make a binary search skip a feasible interval.
	const step = 0.05;
	const maxYaw = maxYawDeg;
	let best = 0;
	for (let magnitude = step; magnitude <= maxYaw + 1e-9; magnitude += step) {
		const yaw = direction * magnitude;
		if (!fitsAt(yaw)) break;
		best = magnitude;
	}
	let low = best;
	let high = Math.min(maxYaw, best + step);
	if (best === maxYaw) high = maxYaw;
	for (let i = 0; i < 30 && high - low > 1e-8; i++) {
		const mid = (low + high) / 2;
		if (fitsAt(direction * mid)) low = mid;
		else high = mid;
	}
	const yaw = direction * low;
	return { ...geom, gazeYawDeg: yaw, centerPx: degToPx({ ...geom, gazeYawDeg: yaw }, 0, 0) };
}
