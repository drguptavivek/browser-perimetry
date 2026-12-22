/**
 * Screening level per point (protocol 5.1):
 *   log10 C_screen = log10 C_f + delta(e) + M,  delta(e) = slope(age) * e
 * Clamped to [C_min, C_max_device]; if more than 10 points hit the upper clamp the test is range-limited.
 */
import type { ConfigBundle } from './config';
import { DEFAULT_CONFIG } from './config';
import type { EyePoint } from './types';

export function hillSlope(ageYears: number, cfg: ConfigBundle = DEFAULT_CONFIG): number {
	const h = cfg.hillOfVision;
	const decades = Math.max(0, Math.floor((ageYears - h.age_breakpoint_years) / 10));
	return h.base_slope_log_per_deg + decades * h.slope_increment_per_decade_above_breakpoint;
}

/**
 * Expected sensitivity fall-off at eccentricity e, in log10 units of contrast: a fixed fovea-to-parafovea
 * step (foveal_offset_log, applied to every point off the fovea) plus a linear fall-off with eccentricity.
 */
export function hillDelta(eccentricityDeg: number, ageYears: number, cfg: ConfigBundle = DEFAULT_CONFIG): number {
	const offset = eccentricityDeg > 0 ? (cfg.hillOfVision.foveal_offset_log ?? 0) : 0;
	return offset + hillSlope(ageYears, cfg) * eccentricityDeg;
}

export interface ScreeningLevel {
	pointId: string;
	contrast: number;
	/** Unclamped value, for telemetry / analysis. */
	rawContrast: number;
	clampedHigh: boolean;
	clampedLow: boolean;
}

export function screeningContrast(
	cF: number,
	eccentricityDeg: number,
	ageYears: number,
	cfg: ConfigBundle = DEFAULT_CONFIG
): { contrast: number; raw: number } {
	const p = cfg.protocol;
	const logC = Math.log10(cF) + hillDelta(eccentricityDeg, ageYears, cfg) + p.screening.margin_log;
	const raw = Math.pow(10, logC);
	return { contrast: Math.min(p.c_max_device, Math.max(p.c_min, raw)), raw };
}

export interface ScreeningPlan {
	levels: Map<string, ScreeningLevel>;
	rangeLimited: boolean;
	clampedHighCount: number;
}

export function planScreeningLevels(
	points: readonly EyePoint[],
	cF: number,
	ageYears: number,
	cfg: ConfigBundle = DEFAULT_CONFIG
): ScreeningPlan {
	const levels = new Map<string, ScreeningLevel>();
	let clampedHighCount = 0;
	for (const pt of points) {
		const { contrast, raw } = screeningContrast(cF, pt.eccentricity, ageYears, cfg);
		const clampedHigh = raw > cfg.protocol.c_max_device;
		if (clampedHigh) clampedHighCount++;
		levels.set(pt.id, { pointId: pt.id, contrast, rawContrast: raw, clampedHigh, clampedLow: raw < cfg.protocol.c_min });
	}
	return {
		levels,
		clampedHighCount,
		rangeLimited: clampedHighCount >= cfg.protocol.screening.range_limited_min_clamped_points
	};
}

/**
 * Demonstration contrast for a patient of the given age (protocol 4.3, 2026-09-12): a fixed margin above the
 * hill model's expected threshold at the demonstration pool's outer eccentricity for a reference (normal) fovea,
 * so older eyes get brighter practice spots; never below `demo.contrast_min`, never above C_max. The
 * demonstration is a comprehension check, not a sensitivity test, so the margin is generous.
 */
export function demoContrast(ageYears: number, cfg: ConfigBundle = DEFAULT_CONFIG): number {
	const d = cfg.protocol.demo;
	const logC = Math.log10(d.reference_foveal_contrast) + hillDelta(d.reference_eccentricity_deg, ageYears, cfg) + d.margin_log;
	return Math.min(cfg.protocol.c_max_device, Math.max(d.contrast_min, Math.pow(10, logC)));
}

/** Contrast raised by a log step and clamped to the device maximum (used for false-negative checks). */
export function raiseContrast(contrast: number, logStep: number, cfg: ConfigBundle = DEFAULT_CONFIG): number {
	return Math.min(cfg.protocol.c_max_device, Math.pow(10, Math.log10(contrast) + logStep));
}
