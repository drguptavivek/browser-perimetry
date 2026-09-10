/**
 * Classic 1-down/1-up staircase on log contrast for the foveal anchor (protocol 4.4).
 * Start at C = 2.0; step down 0.3 log units until the first miss; then step up 0.15 log units until seen.
 * Two reversals terminate. C_f = mean of the two reversal contrasts in log units.
 * Does not converge in max_presentations -> 'unreliable' (caller falls back to the generic C_f).
 * Seen at the device's minimum contrast -> 'floor' (C_f = C_min; the observer is at least that sensitive).
 */
import type { ConfigBundle } from './config';
import { DEFAULT_CONFIG } from './config';
import type { AnchorStatus } from './types';

export interface StaircaseState {
	logC: number;
	presentations: number;
	reversals: number[];
	direction: 'down' | 'up';
	done: boolean;
	status: AnchorStatus | null;
	/** History of (logC, seen) for telemetry / tests. */
	history: { logC: number; seen: boolean }[];
}

export interface StaircaseResult {
	cF: number;
	status: AnchorStatus;
	presentations: number;
}

export function createStaircase(cfg: ConfigBundle = DEFAULT_CONFIG): StaircaseState {
	return {
		logC: Math.log10(cfg.protocol.anchor.start_contrast),
		presentations: 0,
		reversals: [],
		direction: 'down',
		done: false,
		status: null,
		history: []
	};
}

/** Contrast to present next. */
export function staircaseContrast(s: StaircaseState): number {
	return Math.pow(10, s.logC);
}

export function staircaseStep(s: StaircaseState, seen: boolean, cfg: ConfigBundle = DEFAULT_CONFIG): StaircaseState {
	if (s.done) return s;
	const a = cfg.protocol.anchor;
	const logMin = Math.log10(cfg.protocol.c_min);
	const logMax = Math.log10(cfg.protocol.c_max_device);
	const next: StaircaseState = { ...s, reversals: s.reversals.slice(), history: [...s.history, { logC: s.logC, seen }] };
	next.presentations++;

	if (seen && s.logC <= logMin + 1e-9) {
		next.done = true;
		next.status = 'floor';
		return next;
	}

	let reversed = false;
	if (s.direction === 'down' && !seen) reversed = true;
	if (s.direction === 'up' && seen) reversed = true;
	if (reversed) {
		next.reversals.push(s.logC);
		next.direction = s.direction === 'down' ? 'up' : 'down';
	}
	if (next.reversals.length >= a.reversals) {
		next.done = true;
		next.status = 'ok';
		return next;
	}
	if (next.presentations >= a.max_presentations) {
		next.done = true;
		next.status = 'unreliable';
		return next;
	}
	// Descend in coarse steps until the first miss, then ascend in fine steps until seen.
	next.logC = s.logC + (next.direction === 'down' ? -a.step_down_log : a.step_up_log);
	next.logC = Math.min(logMax, Math.max(logMin, next.logC));
	return next;
}

export function staircaseResult(s: StaircaseState, cfg: ConfigBundle = DEFAULT_CONFIG): StaircaseResult {
	const a = cfg.protocol.anchor;
	if (s.status === 'floor') return { cF: cfg.protocol.c_min, status: 'floor', presentations: s.presentations };
	if (s.status !== 'ok' || s.reversals.length < a.reversals) {
		return { cF: a.fallback_c_f, status: 'unreliable', presentations: s.presentations };
	}
	const last = s.reversals.slice(-a.reversals);
	const cF = Math.pow(10, last.reduce((x, y) => x + y, 0) / last.length);
	return { cF, status: cF > a.high_threshold_contrast ? 'high' : 'ok', presentations: s.presentations };
}
