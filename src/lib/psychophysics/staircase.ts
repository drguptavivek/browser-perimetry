/**
 * Foveal anchor staircase (protocol 4.4, bracket estimator, amended 2026-09-12).
 *
 * Warm-up: `warmup_presentations` presentations at the start contrast that must be seen before the descent
 * begins; a warm-up miss is re-presented and is not counted (a blink on the first spot no longer defines the
 * eye). After `warmup_max_misses` misses the start contrast is treated as genuinely unseen.
 *
 * Then a 1-down/1-up staircase: coarse `step_down_log` descent until the first miss, fine `step_up_log` steps
 * in both directions afterwards. Every level keeps a tally of seen and missed responses. The staircase stops
 * when the bracket is established: the dimmest level seen `bracket_confirmations` times sits one fine step
 * above the brightest level missed that many times. C_f is the log midpoint of that bracket, computed from
 * the contrasts actually presented (the caller passes the display-quantised value). A single lapse or a
 * single stray press cannot move the bracket, only delay it.
 *
 * Seen `bracket_confirmations` times at C_min -> 'floor' (C_f = C_min; the observer is at least that
 * sensitive). Missed that many times at C_max -> 'high' with C_f = C_max (nothing brighter can be shown).
 * No bracket within `max_presentations` -> 'unreliable' (caller falls back to the generic C_f).
 */
import type { ConfigBundle } from './config';
import { DEFAULT_CONFIG } from './config';
import type { AnchorStatus } from './types';

export interface LevelTally {
	/** Nominal log10 contrast of the level (the staircase lattice). */
	logC: number;
	/** Log10 contrast actually presented at this level (display-quantised when the caller supplies it). */
	presentedLogC: number;
	seen: number;
	missed: number;
}

export interface StaircaseState {
	/** Nominal log10 contrast to present next. */
	logC: number;
	presentations: number;
	/** Warm-up presentations still to be seen at the start contrast before the descent begins. */
	warmupRemaining: number;
	warmupMisses: number;
	/** True from the first miss onwards: both directions then use the fine step. */
	fine: boolean;
	/** Per-level response tallies, in order of first visit. */
	tallies: LevelTally[];
	/** The established bracket (presented log contrasts), once the staircase has converged. */
	bracket: { lower: number; upper: number } | null;
	done: boolean;
	status: AnchorStatus | null;
	/** History of (presented logC, seen) for telemetry / tests. */
	history: { logC: number; seen: boolean }[];
}

export interface StaircaseResult {
	cF: number;
	status: AnchorStatus;
	presentations: number;
}

const LEVEL_EPS = 1e-6;

export function createStaircase(cfg: ConfigBundle = DEFAULT_CONFIG): StaircaseState {
	const a = cfg.protocol.anchor;
	return {
		logC: Math.log10(a.start_contrast),
		presentations: 0,
		warmupRemaining: Math.max(0, a.warmup_presentations ?? 1),
		warmupMisses: 0,
		fine: false,
		tallies: [],
		bracket: null,
		done: false,
		status: null,
		history: []
	};
}

/** Nominal contrast to present next. */
export function staircaseContrast(s: StaircaseState): number {
	return Math.pow(10, s.logC);
}

function tally(tallies: LevelTally[], logC: number, presentedLogC: number, seen: boolean): LevelTally[] {
	const out = tallies.map((t) => ({ ...t }));
	let t = out.find((x) => Math.abs(x.logC - logC) < LEVEL_EPS);
	if (!t) {
		t = { logC, presentedLogC, seen: 0, missed: 0 };
		out.push(t);
	}
	if (seen) t.seen++;
	else t.missed++;
	return out;
}

/** The bracket, when the dimmest confirmed-seen level sits one fine step above the brightest confirmed-missed level. */
function findBracket(tallies: readonly LevelTally[], confirmations: number, fineStep: number): { lower: number; upper: number } | null {
	const seen = tallies.filter((t) => t.seen >= confirmations);
	const missed = tallies.filter((t) => t.missed >= confirmations);
	if (!seen.length || !missed.length) return null;
	const upper = seen.reduce((a, b) => (b.logC < a.logC ? b : a));
	const lower = missed.reduce((a, b) => (b.logC > a.logC ? b : a));
	if (!(lower.logC < upper.logC - LEVEL_EPS)) return null;
	if (upper.logC - lower.logC > fineStep + LEVEL_EPS) return null;
	return { lower: lower.presentedLogC, upper: upper.presentedLogC };
}

export function staircaseStep(
	s: StaircaseState,
	seen: boolean,
	cfg: ConfigBundle = DEFAULT_CONFIG,
	presentedLogC: number = s.logC
): StaircaseState {
	if (s.done) return s;
	const a = cfg.protocol.anchor;
	const k = Math.max(1, a.bracket_confirmations ?? 2);
	const logMin = Math.log10(cfg.protocol.c_min);
	const logMax = Math.log10(cfg.protocol.c_max_device);
	const next: StaircaseState = { ...s, tallies: s.tallies, history: [...s.history, { logC: presentedLogC, seen }] };
	next.presentations++;

	if (s.warmupRemaining > 0) {
		if (seen) {
			next.warmupRemaining = s.warmupRemaining - 1;
			if (next.warmupRemaining > 0) return next; // same level again
			// Warm-up complete: begin the coarse descent from the start contrast.
			next.logC = Math.min(logMax, Math.max(logMin, s.logC - a.step_down_log));
			return next;
		}
		next.warmupMisses = s.warmupMisses + 1;
		if (next.warmupMisses < (a.warmup_max_misses ?? 1)) return next; // re-present the same level
		// The start contrast is genuinely not seen: leave warm-up; the miss below counts and the staircase ascends.
		next.warmupRemaining = 0;
	}

	next.tallies = tally(s.tallies, s.logC, presentedLogC, seen);
	const here = next.tallies.find((t) => Math.abs(t.logC - s.logC) < LEVEL_EPS)!;

	if (seen && s.logC <= logMin + LEVEL_EPS && here.seen >= k) {
		next.done = true;
		next.status = 'floor';
		return next;
	}
	if (!seen && s.logC >= logMax - LEVEL_EPS && here.missed >= k) {
		next.done = true;
		next.status = 'high';
		return next;
	}
	const bracket = findBracket(next.tallies, k, a.step_up_log);
	if (bracket) {
		next.bracket = bracket;
		next.done = true;
		next.status = 'ok';
		return next;
	}
	if (next.presentations >= a.max_presentations) {
		next.done = true;
		next.status = 'unreliable';
		return next;
	}
	// Coarse descent until the first miss, fine steps in both directions afterwards.
	if (!seen) next.fine = true;
	const step = seen ? -(next.fine ? a.step_up_log : a.step_down_log) : a.step_up_log;
	next.logC = Math.min(logMax, Math.max(logMin, s.logC + step));
	return next;
}

export function staircaseResult(s: StaircaseState, cfg: ConfigBundle = DEFAULT_CONFIG): StaircaseResult {
	const a = cfg.protocol.anchor;
	if (s.status === 'floor') return { cF: cfg.protocol.c_min, status: 'floor', presentations: s.presentations };
	if (s.status === 'high' && !s.bracket) return { cF: cfg.protocol.c_max_device, status: 'high', presentations: s.presentations };
	if (s.status !== 'ok' || !s.bracket) {
		return { cF: a.fallback_c_f, status: 'unreliable', presentations: s.presentations };
	}
	const cF = Math.pow(10, (s.bracket.lower + s.bracket.upper) / 2);
	return { cF, status: cF > a.high_threshold_contrast ? 'high' : 'ok', presentations: s.presentations };
}
