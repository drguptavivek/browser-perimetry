/**
 * Deterministic headless simulation of the full test loop. A virtual clock replaces requestAnimationFrame:
 * every trial costs ISI + stimulus duration + (response latency or the full response window).
 */
import { computeGeometry, type ScreenSpec } from '../geometry';
import { fitGridToScreen, gridForEye } from '../grid';
import { createRng } from '../rng';
import { TestRunner, type RunnerOptions } from '../runner';
import type { Eye, TestResult, TrialOutcome } from '../types';
import { DEFAULT_CONFIG, type ConfigBundle } from '../config';
import { SimulatedObserver, type ObserverParams } from './observer';
import { PERSONAS, type PersonaName } from './personas';
import { thresholdMap, type SyntheticField } from '../fixtures/fields';
import { hillDelta } from '../screening';
import { expectedBlindSpot } from '../grid';

export interface SimulationOptions {
	field: SyntheticField;
	eye?: Eye;
	ageYears?: number;
	fovealContrast?: number;
	seed: number;
	screen?: ScreenSpec;
	/** Observer behaviour preset; explicit `observer` overrides are applied on top. */
	persona?: PersonaName;
	observer?: Partial<Omit<ObserverParams, 'logThresholdByPoint' | 'fovealLogThreshold' | 'blindSpot'>>;
	/** Offset the true blind spot from the expected location (deg) to exercise mapping. */
	blindSpotOffset?: { x: number; y: number };
	angleOk?: boolean;
	cfg?: ConfigBundle;
	/** Take the midway rest (adds 10 s). */
	takeRest?: boolean;
}

export interface SimulationRun {
	result: TestResult;
	durationMs: number;
	/** Duration of the main screening test alone (protocol 4.6), excluding demo, anchor and blind-spot mapping. */
	mainDurationMs: number;
	trials: number;
	runner: TestRunner;
}

export const REFERENCE_SCREEN: ScreenSpec = { diagonalIn: 23.8, cssWidth: 1920, cssHeight: 1080, dpr: 1 };

export function simulateTest(o: SimulationOptions): SimulationRun {
	const cfg = o.cfg ?? DEFAULT_CONFIG;
	const eye = o.eye ?? 'OD';
	const age = o.ageYears ?? 45;
	const rng = createRng(o.seed ^ 0x9e3779b9);
	const geom = computeGeometry(o.screen ?? REFERENCE_SCREEN, cfg.protocol.viewing_distance_mm);
	const fit = fitGridToScreen(eye, geom, cfg.protocol.stimulus_diameter_deg, cfg.grid, cfg.protocol.central_supplement.enabled);
	const allPoints = gridForEye(eye, cfg.grid, { central: true });
	const tm = thresholdMap(o.field, { eye, ageYears: age, fovealContrast: o.fovealContrast ?? 0.15, cfg });
	const bs = expectedBlindSpot(eye, cfg.grid);
	const observer = new SimulatedObserver(
		{
			logThresholdByPoint: tm.byPoint,
			fovealLogThreshold: tm.fovealLog,
			sigma: 0.12,
			falsePositiveRate: 0.02,
			lapseRate: 0.02,
			fixationLossRate: 0.05,
			latencyMeanMs: 380,
			latencySdMs: 90,
			offGridLogThreshold: tm.fovealLog + hillDelta(15, age, cfg),
			// Nearest grid point within 4.5 deg gives the threshold at a displaced retinal location.
			logThresholdAt: (x, y) => {
				let best: { d: number; id: string } | null = null;
				for (const q of allPoints) {
					const d = Math.hypot(q.x - x, q.y - y);
					if (d <= 4.5 && (!best || d < best.d)) best = { d, id: q.id };
				}
				return best ? tm.byPoint.get(best.id) : undefined;
			},
			...(o.persona ? PERSONAS[o.persona].params : {}),
			blindSpot: { x: bs.x + (o.blindSpotOffset?.x ?? 0), y: bs.y + (o.blindSpotOffset?.y ?? 0), radius: 2.6 },
			...o.observer
		},
		rng
	);
	const opts: RunnerOptions = { eye, ageYears: age, points: fit.points, gridVariant: fit.variant, omittedPoints: fit.omitted, angleOk: o.angleOk ?? true, seed: o.seed, cfg };
	const runner = new TestRunner(opts);
	const dur = cfg.protocol.stimulus_duration_ms;
	let clock = 0;
	let trials = 0;
	let mainStart = 0;
	for (;;) {
		const step = runner.next();
		if (step.type === 'done') break;
		if (step.type === 'phase') {
			clock += 3000; // instruction audio between phases
			if (step.phase === 'main') mainStart = clock;
			continue;
		}
		if (step.type === 'pause') {
			runner.pauseStarted(clock);
			clock += 8000;
			runner.instructionReplayed(clock);
			clock += 4000;
			runner.resume(clock);
			continue;
		}
		if (step.type === 'rest_offer') {
			if (o.takeRest) {
				runner.restTaken(clock, clock + 10000);
				clock += 10000;
			} else runner.declineRest();
			continue;
		}
		const t = step.trial;
		clock += t.isiMs;
		const onset = clock;
		const offset = onset + dur;
		const latency = observer.respond(t, t.windowMs);
		const outcome: TrialOutcome = {
			onsetMs: onset,
			offsetMs: offset,
			framesShown: Math.round(dur / 16.67),
			frameIntervalMeanMs: 16.67,
			frameIntervalMaxMs: 16.67,
			responseMs: latency,
			responseSource: latency === null ? null : 'simulated',
			xPx: null,
			yPx: null,
			rgbRendered: null
		};
		runner.report(outcome);
		clock = latency === null ? onset + t.windowMs : onset + latency; // ISI restarts from the response
		if (observer.spuriousPress()) runner.recordSpurious(clock + 200, 'simulated');
		trials++;
	}
	return { result: runner.result(), durationMs: clock, mainDurationMs: mainStart ? clock - mainStart : 0, trials, runner };
}

export interface BatchSummary {
	runs: number;
	tierCounts: Record<string, number>;
	meanDurationMs: number;
	maxDurationMs: number;
	meanMainDurationMs: number;
	meanTrials: number;
	reliableFraction: number;
	meanCf: number;
	/** First-attempt results withheld by the owner-approved blank-catch gate, still included in tierCounts. */
	fpGateRetests: number;
}

export function simulateBatch(base: Omit<SimulationOptions, 'seed'>, runs: number, seed0 = 1000): BatchSummary {
	const tierCounts: Record<string, number> = { RED: 0, AMBER: 0, GREEN: 0, RETEST: 0 };
	let fpGateRetests = 0;
	let dur = 0,
		mainDur = 0,
		maxDur = 0,
		trials = 0,
		reliable = 0,
		cf = 0;
	for (let i = 0; i < runs; i++) {
		const r = simulateTest({ ...base, seed: seed0 + i });
		tierCounts[r.result.tier]++;
		if (r.result.tier === 'RETEST' && r.runner.cfg.protocol.tier.fp_failure_requires_retest && r.result.reliability.reasons.includes('false_positives')) fpGateRetests++;
		dur += r.durationMs;
		mainDur += r.mainDurationMs;
		maxDur = Math.max(maxDur, r.durationMs);
		trials += r.trials;
		if (r.result.reliability.reliable) reliable++;
		cf += Math.log10(r.result.cF);
	}
	return { runs, tierCounts, fpGateRetests, meanDurationMs: dur / runs, maxDurationMs: maxDur, meanMainDurationMs: mainDur / runs, meanTrials: trials / runs, reliableFraction: reliable / runs, meanCf: Math.pow(10, cf / runs) };
}
