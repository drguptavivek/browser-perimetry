/**
 * Luminance model. Absolute luminance is unknown; everything is a linear fraction of max white.
 * A per-session display gamma (from the technician's match task) linearises the panel.
 */
import { BACKGROUND_FRACTION, C_MAX_DEVICE } from './config';

export interface GammaEstimate {
	gamma1: number;
	gamma2: number;
	gammaUsed: number;
	/** null when acceptable, otherwise why it was rejected. */
	rejection: 'out_of_range' | 'inconsistent' | null;
}

export const GAMMA_MIN = 1.6;
export const GAMMA_MAX = 2.8;
export const GAMMA_MAX_DISAGREEMENT = 0.3;

/**
 * Gamma from a brightness match. The technician sets an encoded grey value v in (0,1) that looks equal
 * to a fine stripe pattern of linear mean `linearTarget` (0.5 for 50 % density, 0.25 for 25 %).
 * If the panel has gamma g then v^g = linearTarget, so g = ln(linearTarget) / ln(v).
 */
export function gammaFromMatch(encodedGrey: number, linearTarget: number): number {
	if (!(encodedGrey > 0 && encodedGrey < 1)) return NaN;
	return Math.log(linearTarget) / Math.log(encodedGrey);
}

export function estimateGamma(grey50: number, grey25: number): GammaEstimate {
	const gamma1 = gammaFromMatch(grey50, 0.5);
	const gamma2 = gammaFromMatch(grey25, 0.25);
	const gammaUsed = (gamma1 + gamma2) / 2;
	let rejection: GammaEstimate['rejection'] = null;
	if (!Number.isFinite(gamma1) || !Number.isFinite(gamma2)) rejection = 'out_of_range';
	else if (gamma1 < GAMMA_MIN || gamma1 > GAMMA_MAX || gamma2 < GAMMA_MIN || gamma2 > GAMMA_MAX) rejection = 'out_of_range';
	else if (Math.abs(gamma1 - gamma2) > GAMMA_MAX_DISAGREEMENT) rejection = 'inconsistent';
	return { gamma1, gamma2, gammaUsed, rejection };
}

/** Encoded drive value in [0,1] that renders a requested linear fraction on a panel of the given gamma. */
export function encode(linear: number, gamma: number): number {
	const l = Math.min(1, Math.max(0, linear));
	return Math.pow(l, 1 / gamma);
}

/** 8-bit channel value for a linear fraction. */
export function encode8(linear: number, gamma: number): number {
	return Math.round(encode(linear, gamma) * 255);
}

/** Linear fraction actually shown by an 8-bit drive value. */
export function decode8(value: number, gamma: number): number {
	return Math.pow(Math.min(255, Math.max(0, value)) / 255, gamma);
}

/** Linear stimulus luminance fraction for Weber contrast C on the standard background. */
export function stimulusLinear(contrast: number, background = BACKGROUND_FRACTION): number {
	return Math.min(1, background * (1 + contrast));
}

/**
 * The Weber contrast an 8-bit panel of the given gamma actually shows for a requested contrast: both the
 * background and the stimulus are rounded to a drive value first. Near the background the rounding is
 * coarse (a few percent of contrast per code value), which is why the anchor staircase records this value
 * rather than the nominal one.
 */
export function realisableContrast(contrast: number, gamma: number, background = BACKGROUND_FRACTION): number {
	if (!Number.isFinite(gamma) || gamma <= 0 || !(background > 0)) return contrast;
	const bg = decode8(encode8(background, gamma), gamma);
	const stim = decode8(encode8(stimulusLinear(contrast, background), gamma), gamma);
	return Math.max(0, stim / bg - 1);
}

/** The largest Weber contrast the panel can produce: (1 / background) - 1. */
export function cMaxForBackground(background = BACKGROUND_FRACTION): number {
	return 1 / background - 1;
}

/** Grey RGB (8-bit) for a linear fraction. */
export function greyRgb8(linear: number, gamma: number): [number, number, number] {
	const v = encode8(linear, gamma);
	return [v, v, v];
}

export function rgb8FromLinear(rgb: readonly [number, number, number], gamma: number): [number, number, number] {
	return [encode8(rgb[0], gamma), encode8(rgb[1], gamma), encode8(rgb[2], gamma)];
}

export { BACKGROUND_FRACTION, C_MAX_DEVICE };
