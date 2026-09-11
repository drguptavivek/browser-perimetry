/**
 * Pure drawing for the perimetry canvas. The presentation is static — a frame is drawn once when the
 * stimulus appears and once when it is removed, never redrawn on a timer — so there is no animation
 * loop here. Everything that computes a screen position or colour is a plain function so it can be
 * unit-tested without a `CanvasRenderingContext2D` (see render.test.ts); the `draw*` functions are the
 * thin, untested wrappers that actually touch the canvas.
 */
import { DEFAULT_CONFIG } from '../psychophysics/config';
import { angularDiameterPx, degToPx, type ScreenGeometry } from '../psychophysics/geometry';
import { BACKGROUND_FRACTION, encode8, rgb8FromLinear, stimulusLinear } from '../psychophysics/luminance';
import type { FixationTarget } from '../domain';

const FIXATION = DEFAULT_CONFIG.protocol.fixation_target;
/** Amber, as a linear-luminance fraction per channel (see protocol.json `fixation_target.linear_rgb`). */
export const FIXATION_LINEAR_RGB = FIXATION.linear_rgb as [number, number, number];

export interface CanvasSize {
	cssWidth: number;
	cssHeight: number;
	dpr: number;
	/** Browser zoom/visual viewport scale when available; used to invalidate geometry. */
	visualViewportScale?: number;
}

export function currentWindowSize(): CanvasSize {
	return {
		cssWidth: window.innerWidth,
		cssHeight: window.innerHeight,
		dpr: window.devicePixelRatio || 1,
		visualViewportScale: window.visualViewport?.scale
	};
}

/** Sizes the canvas's backing store to `dpr` while keeping its CSS (layout) size at the window size. */
export function sizeCanvasToWindow(canvas: HTMLCanvasElement, size: CanvasSize = currentWindowSize()): void {
	canvas.style.width = `${size.cssWidth}px`;
	canvas.style.height = `${size.cssHeight}px`;
	canvas.width = Math.round(size.cssWidth * size.dpr);
	canvas.height = Math.round(size.cssHeight * size.dpr);
}

/** Sizes the canvas and returns a 2D context pre-scaled so all drawing below happens in CSS px. */
export function prepareCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; size: CanvasSize } {
	const size = currentWindowSize();
	sizeCanvasToWindow(canvas, size);
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('2d canvas context unavailable');
	ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
	return { ctx, size };
}

function rgbCss(rgb8: readonly [number, number, number]): string {
	return `rgb(${rgb8[0]}, ${rgb8[1]}, ${rgb8[2]})`;
}

/** Fills the whole canvas with the background luminance, gamma-encoded for this session. */
export function drawBackground(ctx: CanvasRenderingContext2D, cssWidth: number, cssHeight: number, gamma: number): void {
	const v = encode8(BACKGROUND_FRACTION, gamma);
	ctx.fillStyle = rgbCss([v, v, v]);
	ctx.fillRect(0, 0, cssWidth, cssHeight);
}

export interface FixationDot {
	x: number;
	y: number;
	radiusPx: number;
}

/** Pure geometry for the four dots forming the fixation diamond (no canvas needed — unit-testable). */
export function fixationDotRects(geom: ScreenGeometry, target: FixationTarget): FixationDot[] {
	const spanDeg = target === 'large' ? FIXATION.large_deg : FIXATION.small_deg;
	const half = spanDeg / 2;
	const radiusPx = angularDiameterPx(geom, FIXATION.dot_deg) / 2;
	const offsetsDeg: [number, number][] = [
		[half, 0],
		[-half, 0],
		[0, half],
		[0, -half]
	];
	return offsetsDeg.map(([dx, dy]) => {
		const { x, y } = degToPx(geom, dx, dy);
		return { x, y, radiusPx };
	});
}

export interface FixationSpec {
	target: FixationTarget;
	gamma: number;
}

export function drawFixation(ctx: CanvasRenderingContext2D, geom: ScreenGeometry, spec: FixationSpec): void {
	ctx.fillStyle = rgbCss(rgb8FromLinear(FIXATION_LINEAR_RGB, spec.gamma));
	for (const dot of fixationDotRects(geom, spec.target)) {
		ctx.beginPath();
		ctx.arc(dot.x, dot.y, dot.radiusPx, 0, Math.PI * 2);
		ctx.fill();
	}
}

export interface StimulusRect {
	x: number;
	y: number;
	radiusPx: number;
	rgb8: [number, number, number];
}

/** Pure geometry + colour for a stimulus: pixel centre, radius, and the rendered 8-bit grey. */
export function stimulusRect(
	geom: ScreenGeometry,
	xDeg: number,
	yDeg: number,
	contrast: number,
	gamma: number,
	sizeDeg: number = DEFAULT_CONFIG.protocol.stimulus_diameter_deg
): StimulusRect {
	const { x, y } = degToPx(geom, xDeg, yDeg);
	const radiusPx = angularDiameterPx(geom, sizeDeg) / 2;
	const v = encode8(stimulusLinear(contrast), gamma);
	return { x, y, radiusPx, rgb8: [v, v, v] };
}

/** Draws the stimulus as a filled circle (canvas arcs are anti-aliased by default). Returns what it drew. */
export function drawStimulus(
	ctx: CanvasRenderingContext2D,
	geom: ScreenGeometry,
	xDeg: number,
	yDeg: number,
	contrast: number,
	gamma: number,
	sizeDeg?: number
): StimulusRect {
	const rect = stimulusRect(geom, xDeg, yDeg, contrast, gamma, sizeDeg);
	ctx.fillStyle = rgbCss(rect.rgb8);
	ctx.beginPath();
	ctx.arc(rect.x, rect.y, rect.radiusPx, 0, Math.PI * 2);
	ctx.fill();
	return rect;
}

/**
 * One static frame: background + fixation, plus the stimulus when present. `stimulus === null` also
 * covers an `fp_catch` trial, where nothing should be drawn even though a trial is "showing".
 * Returns the drawn stimulus rect (for telemetry — `xPx`/`yPx`/`rgbRendered`), or null when none was drawn.
 */
export function drawFrame(
	ctx: CanvasRenderingContext2D,
	geom: ScreenGeometry,
	size: Pick<CanvasSize, 'cssWidth' | 'cssHeight'>,
	gamma: number,
	fixation: FixationSpec,
	stimulus: { xDeg: number; yDeg: number; contrast: number; sizeDeg?: number } | null
): StimulusRect | null {
	drawBackground(ctx, size.cssWidth, size.cssHeight, gamma);
	drawFixation(ctx, geom, fixation);
	if (!stimulus) return null;
	return drawStimulus(ctx, geom, stimulus.xDeg, stimulus.yDeg, stimulus.contrast, gamma, stimulus.sizeDeg);
}
