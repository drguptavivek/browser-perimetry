/**
 * Headless test runner: the single source of truth for the session protocol (4.3 - 4.7).
 * It has no notion of a canvas or a clock. A presenter (the canvas loop, or the simulation harness) calls
 * `next()` to learn what to do, shows the trial, and calls `report()` with measured outcomes.
 */
import type { ConfigBundle } from './config';
import { DEFAULT_CONFIG, configVersion } from './config';
import { computeResult } from './classification';
import { AnchorPhase } from './phases/anchor';
import { BlindSpotPhase } from './phases/blindspot';
import { DemoPhase } from './phases/demo';
import { GrossPhase } from './phases/gross';
import { MainPhase } from './phases/main';
import { createRng, type Rng } from './rng';
import { jitteredIsi } from './scheduler';
import { planScreeningLevels, type ScreeningPlan } from './screening';
import type {
	AbortReason,
	AnchorStatus,
	BlindSpotStatus,
	Eye,
	EyePoint,
	GridVariant,
	PresentationRecord,
	ResponseSource,
	SpuriousResponse,
	TestResult,
	Trial,
	TrialOutcome
} from './types';

export type PhaseName = 'demo' | 'gross' | 'anchor' | 'blindspot' | 'main' | 'done';

export type RunnerStep =
	| { type: 'trial'; trial: Trial }
	| { type: 'pause'; reason: 'fixation_losses' | 'false_positives' }
	| { type: 'rest_offer' }
	| { type: 'phase'; phase: PhaseName }
	| { type: 'done' };

export interface RunnerOptions {
	eye: Eye;
	ageYears: number;
	points: readonly EyePoint[];
	gridVariant: GridVariant;
	omittedPoints: readonly string[];
	angleOk: boolean;
	seed?: number;
	cfg?: ConfigBundle;
	/** Whether the coarse gross check can be rendered inside the calibrated drawable area. */
	grossDrawable?: boolean;
	/** Start an explicit linked gross recheck instead of running the standard demonstration. */
	startWithGross?: boolean;
	/** Session display gamma; the anchor staircase presents contrasts the 8-bit panel can actually render. */
	gamma?: number;
}

export class TestRunner {
	readonly cfg: ConfigBundle;
	readonly rng: Rng;
	readonly presentations: PresentationRecord[] = [];
	readonly spurious: SpuriousResponse[] = [];
	phase: PhaseName = 'demo';
	abortReason: AbortReason | null = null;
	pauses = 0;
	cF: number;
	anchorStatus: AnchorStatus = 'unreliable';
	anchorPresentations = 0;
	blindSpot: { x: number; y: number } | null = null;
	blindSpotStatus: BlindSpotStatus = 'not_found';
	plan: ScreeningPlan | null = null;

	private demo: DemoPhase;
	private anchor: AnchorPhase;
	private blind: BlindSpotPhase;
	private main: MainPhase | null = null;
	private gross: GrossPhase | null = null;
	private seq = 0;
	private current: Trial | null = null;
	private announced = new Set<PhaseName>();
	private consecutiveFl = 0;
	private fpSincePause = 0;
	private pendingPause: 'fixation_losses' | 'false_positives' | null = null;
	private waiting: 'pause' | 'rest' | null = null;

	constructor(readonly opts: RunnerOptions) {
		this.cfg = opts.cfg ?? DEFAULT_CONFIG;
		this.rng = createRng(opts.seed ?? 1);
		this.cF = this.cfg.protocol.anchor.fallback_c_f;
		this.demo = new DemoPhase(opts.points, opts.ageYears, this.cfg, this.rng);
		this.anchor = new AnchorPhase(this.cfg, opts.gamma);
		this.blind = new BlindSpotPhase(opts.eye, this.cfg, this.rng);
		if (opts.startWithGross) {
			this.abortReason = 'gross_recheck';
			if (opts.grossDrawable === false) {
				this.phase = 'done';
			} else {
				this.phase = 'gross';
				this.gross = new GrossPhase(this.opts.eye, this.cfg, this.rng);
			}
		}
	}

	private isi(): number {
		return jitteredIsi(this.rng, this.cfg.protocol.isi_min_ms, this.cfg.protocol.isi_max_ms);
	}

	private trial(partial: Omit<Trial, 'seq' | 'isiMs' | 'sizeDeg' | 'windowMs'> & Partial<Pick<Trial, 'sizeDeg' | 'windowMs'>>): RunnerStep {
		this.current = {
			sizeDeg: this.cfg.protocol.stimulus_diameter_deg,
			windowMs: this.cfg.protocol.response_window_ms,
			...partial,
			seq: this.seq++,
			isiMs: this.isi()
		};
		return { type: 'trial', trial: this.current };
	}

	private announce(phase: PhaseName): RunnerStep | null {
		if (this.announced.has(phase)) return null;
		this.announced.add(phase);
		this.phase = phase;
		return { type: 'phase', phase };
	}

	/** Ask what to do next. Idempotent while a trial is outstanding (returns the same trial). */
	next(): RunnerStep {
		if (this.current) return { type: 'trial', trial: this.current };
		if (this.abortReason && this.phase !== 'gross') return { type: 'done' };
		if (this.waiting === 'pause') return { type: 'pause', reason: this.pendingPause! };
		if (this.waiting === 'rest') return { type: 'rest_offer' };

		if (this.phase === 'demo') {
			const a = this.announce('demo');
			if (a) return a;
			if (!this.demo.done) {
				const p = this.demo.nextPoint()!;
				return this.trial({ kind: 'demo', pointId: p.id, xDeg: p.x, yDeg: p.y, contrast: this.demo.contrast, passNumber: 0, classificationPass: null });
			}
			if (this.demo.failed) {
				// Demonstration failed twice: the main test is not run (abortReason = demo_failed), but a short
				// gross field check at C_max with a size V-equivalent spot looks for coherent severe loss.
				this.abortReason = 'demo_failed';
				if (this.opts.grossDrawable === false) {
					// Never score an unrenderable point as a patient miss and never run a partial gross check.
					this.phase = 'done';
				} else {
					this.gross = new GrossPhase(this.opts.eye, this.cfg, this.rng);
					this.phase = 'gross';
				}
			} else {
				this.phase = 'anchor';
			}
		}
		if (this.phase === 'gross') {
			const a = this.announce('gross');
			if (a) return a;
			const spec = this.gross!.nextTrial();
			if (spec) {
				return this.trial({ kind: spec.kind, pointId: spec.point?.id ?? null, xDeg: spec.x, yDeg: spec.y, contrast: spec.contrast, sizeDeg: spec.sizeDeg, windowMs: spec.windowMs, passNumber: 0, classificationPass: null });
			}
			this.phase = 'done';
			return { type: 'done' };
		}
		if (this.phase === 'anchor') {
			const a = this.announce('anchor');
			if (a) return a;
			const c = this.anchor.nextContrast();
			if (c !== null) return this.trial({ kind: 'anchor', pointId: null, xDeg: 0, yDeg: 0, contrast: c, passNumber: 0, classificationPass: null });
			const r = this.anchor.result();
			this.cF = r.cF;
			this.anchorStatus = r.status;
			this.anchorPresentations = r.presentations;
			this.phase = 'blindspot';
		}
		if (this.phase === 'blindspot') {
			const a = this.announce('blindspot');
			if (a) return a;
			const probe = this.blind.nextProbe();
			if (probe) return this.trial({ kind: 'blindspot', pointId: null, xDeg: probe.x, yDeg: probe.y, contrast: this.blind.contrast, passNumber: 0, classificationPass: null });
			this.blindSpot = this.blind.centre;
			this.blindSpotStatus = this.blind.status;
			this.plan = planScreeningLevels(this.opts.points, this.cF, this.opts.ageYears, this.cfg);
			this.main = new MainPhase(this.opts.points, this.plan.levels, this.blindSpot, this.cfg, this.rng);
			this.phase = 'main';
		}
		if (this.phase === 'main') {
			const a = this.announce('main');
			if (a) return a;
			const m = this.main!;
			if (this.pendingPause) {
				this.waiting = 'pause';
				return { type: 'pause', reason: this.pendingPause };
			}
			if (m.takeRestOffer()) {
				this.waiting = 'rest';
				return { type: 'rest_offer' };
			}
			const spec = m.nextTrial();
			if (spec) {
				return this.trial({ kind: spec.kind, pointId: spec.point?.id ?? null, xDeg: spec.x, yDeg: spec.y, contrast: spec.contrast, passNumber: spec.passNumber, classificationPass: spec.classificationPass });
			}
			this.phase = 'done';
		}
		return { type: 'done' };
	}

	/** Report the measured outcome of the outstanding trial. */
	report(outcome: TrialOutcome): PresentationRecord | null {
		const t = this.current;
		if (!t) {
			if (this.abortReason) return null; // a trial in flight when the test was aborted is discarded
			throw new Error('report() without an outstanding trial');
		}
		this.current = null;
		const seen = outcome.responseMs !== null;
		const rec: PresentationRecord = { ...t, ...outcome };
		this.presentations.push(rec);
		switch (t.kind) {
			case 'demo':
				this.demo.record(seen);
				break;
			case 'anchor':
				this.anchor.record(seen);
				break;
			case 'blindspot':
				this.blind.record(seen);
				break;
			case 'gross_check':
				this.gross!.record();
				break;
			default: {
				if (this.phase === 'gross') {
					this.gross!.record(); // blank catch inside the gross check
					break;
				}
				this.main!.record(seen);
				this.trackIntervention(t, seen);
			}
		}
		return rec;
	}

	private trackIntervention(t: Trial, seen: boolean): void {
		const iv = this.cfg.protocol.intervention;
		if (t.kind === 'fixation_check') {
			this.consecutiveFl = seen ? this.consecutiveFl + 1 : 0;
			if (this.consecutiveFl >= iv.consecutive_fl_for_pause) this.requestPause('fixation_losses');
		} else if (t.kind === 'fp_catch' && seen) {
			this.fpSincePause++;
			if (this.fpSincePause >= iv.fp_for_pause) this.requestPause('false_positives');
		}
	}

	private requestPause(reason: 'fixation_losses' | 'false_positives'): void {
		this.consecutiveFl = 0;
		this.fpSincePause = 0;
		if (this.pauses >= this.cfg.protocol.intervention.max_pauses_before_unreliable) return; // complete the test; it is marked unreliable
		this.pendingPause = reason;
	}

	/** Presenter acknowledges a pause: it has stopped presenting at `nowMs`. */
	pauseStarted(nowMs: number): void {
		if (this.waiting !== 'pause') return;
		this.pauses++;
		this.event('pause', nowMs);
	}

	/** Presenter has replayed the instruction audio. */
	instructionReplayed(nowMs: number): void {
		this.event('instruction_replay', nowMs);
	}

	/** Presenter resumes after a pause or rest. */
	resume(nowMs: number): void {
		if (this.waiting === 'pause') this.event('resume', nowMs);
		this.waiting = null;
		this.pendingPause = null;
	}

	/** Rest offer declined or finished (no telemetry row unless it was an actual pause). */
	declineRest(): void {
		if (this.waiting === 'rest') this.waiting = null;
	}

	restTaken(startMs: number, endMs: number): void {
		if (this.waiting !== 'rest') return;
		this.event('pause', startMs);
		this.event('resume', endMs);
		this.waiting = null;
	}

	private event(kind: 'pause' | 'resume' | 'instruction_replay', nowMs: number): void {
		this.presentations.push({
			seq: this.seq++,
			kind,
			pointId: null,
			xDeg: 0,
			yDeg: 0,
			contrast: null,
			sizeDeg: 0,
			windowMs: 0,
			isiMs: 0,
			passNumber: this.main ? this.main.pass : 0,
			classificationPass: null,
			onsetMs: nowMs,
			offsetMs: nowMs,
			framesShown: 0,
			frameIntervalMeanMs: 0,
			frameIntervalMaxMs: 0,
			responseMs: null,
			responseSource: null,
			xPx: null,
			yPx: null,
			rgbRendered: null
		});
	}

	recordSpurious(timestampMs: number, source: ResponseSource): void {
		this.spurious.push({ timestampMs, responseSource: source });
	}

	abort(reason: AbortReason): void {
		this.abortReason = reason;
		this.current = null;
		this.phase = 'done';
	}

	get done(): boolean {
		return this.phase === 'done' && !this.current;
	}

	result(): TestResult {
		const computed = computeResult(this.presentations, {
			points: this.opts.points,
			angleOk: this.opts.angleOk,
			blindSpotStatus: this.blindSpotStatus,
			pauses: this.pauses,
			abortReason: this.abortReason,
			anchorStatus: this.anchorStatus,
			cfg: this.cfg
		});
		return {
			eye: this.opts.eye,
			gridVariant: this.opts.gridVariant,
			omittedPoints: [...this.opts.omittedPoints],
			cF: this.cF,
			anchorStatus: this.anchorStatus,
			anchorPresentations: this.anchorPresentations,
			blindSpotXY: this.blindSpot ?? this.blind.expected,
			blindSpotStatus: this.blindSpotStatus,
			rangeLimited: this.plan?.rangeLimited ?? false,
			reliability: computed.reliability,
			points: computed.points,
			clusters: computed.clusters,
			nonNormalCount: computed.nonNormalCount,
			absoluteCount: computed.absoluteCount,
			tier: computed.tier,
			abortReason: this.abortReason,
			grossField: computed.grossField,
			configVersion: configVersion(this.cfg)
		};
	}
}
