/**
 * CanvasPresenter: the only thing that turns a `TestRunner`'s protocol decisions into an actual
 * on-screen presentation and actual key/pointer/touch responses back into `TrialOutcome`s. Driven by
 * `requestAnimationFrame` + `performance.now()` so it measures real frame timestamps at 60/90/120 Hz
 * rather than assuming a cadence.
 *
 * Per-trial timing (protocol 4.x, see docs/ARCHITECTURE.md "Test-session data flow"):
 *  - ISI: the gap before the next stimulus is measured from the *previous* trial's response time if
 *    it had one, else from that trial's response-window end. This is why `isiAnchorMs` is set in every
 *    exit path (finalizeTrial / resumeFromPause / declineRest / finishRest / phaseAudioDone) rather
 *    than just once.
 *  - Onset is the rAF timestamp of the first frame that shows the stimulus; it stays on screen (no
 *    further redraws — this is a static display) until >= `stimulus_duration_ms` has elapsed by frame
 *    timestamps, at which point offset is the first frame timestamp *without* it.
 *  - The response window is 1500 ms from onset and spans both the visible and post-offset period; the
 *    first response in that span wins, whenever it arrives (including while still visible). Everything
 *    else reported by `input.ts` while no trial is awaiting its first response is spurious.
 *
 * The steady-state per-frame path (the `showing`/`window` cases in `loop`) does no allocation: frame
 * timestamps go into a fixed-size `Float64Array`, and outcome objects are only built once per trial.
 */
import { get, writable, type Readable } from 'svelte/store';
import type { FixationTarget } from '../domain';
import { fitsOnScreen, type ScreenGeometry } from '../psychophysics/geometry';
import type { PhaseName, TestRunner } from '../psychophysics/runner';
import type { AbortReason, ResponseSource, Trial, TrialOutcome } from '../psychophysics/types';
import { createFullscreenController, type FullscreenController, type FullscreenStatus } from './fullscreen';
import { ResponseCapture, type InputResponse } from './input';
import { drawFrame, prepareCanvas, type CanvasSize } from './render';

/** Frame timestamps are sampled every tick while a stimulus is visible; 512 comfortably covers
 *  200 ms at any real panel refresh rate (e.g. ~48 frames at 240 Hz) without reallocating. */
const FRAME_BUF_CAPACITY = 512;

export type PresenterEvent =
	| { type: 'phase'; phase: PhaseName }
	| { type: 'pause'; reason: 'fixation_losses' | 'false_positives' }
	| { type: 'rest_offer' }
	| { type: 'fullscreen'; status: FullscreenStatus }
	| { type: 'visibility'; hidden: boolean }
	| { type: 'done' }
	| { type: 'aborted'; reason: AbortReason };

export interface PresenterState {
	phase: PhaseName | 'idle';
	trialsDone: number;
	estimatedTrials: number;
	/** trialsDone / estimatedTrials, clamped to [0, 1]. */
	progress: number;
	running: boolean;
	pausedForFullscreen: boolean;
	pausedForVisibility: boolean;
	fullscreenStatus: FullscreenStatus;
	lastEvent: PresenterEvent | null;
}

type Mode = 'idle' | 'awaiting-isi' | 'showing' | 'window' | 'awaiting-phase' | 'paused' | 'resting' | 'done';

export interface CanvasPresenterOptions {
	canvas: HTMLCanvasElement;
	runner: TestRunner;
	geom: ScreenGeometry;
	/** Session display gamma from the device check (luminance.estimateGamma). */
	gamma: number;
	fixationTarget: FixationTarget;
	/** Rough total-trial estimate for the progress bar; the exact count depends on staircase outcomes. */
	estimatedTrials: number;
	/** Overridable for tests; defaults to a controller on `document.documentElement`. */
	fullscreen?: FullscreenController;
	/**
	 * Test/e2e hook only: called synchronously the instant a trial's stimulus (or an `fp_catch`
	 * blank) is shown, with the trial and its measured onset. Lets a `?sim=1` harness dispatch a
	 * synthetic response through the same `input.ts` path a real key/pointer/touch press would take,
	 * so Playwright measures real presentation timing without a human present. No-op in production.
	 */
	onTrialStart?: (trial: Trial, onsetMs: number) => void;
	/**
	 * Test/e2e hook only: lets a `?sim=1&fast=1` harness shorten the inter-stimulus interval and the
	 * response window of each trial as presented (the stimulus duration is never changed, and the runner's
	 * telemetry keeps the protocol's nominal values). No-op in production.
	 */
	transformTrial?: (trial: Trial) => Trial;
	/** Optional parent-owned display fingerprint check (for example, the selected monitor profile). */
	isGeometryValid?: () => boolean;
}

const GEOMETRY_CHANGED_ABORT: AbortReason = 'geometry_changed';

function initialState(estimatedTrials: number): PresenterState {
	return {
		phase: 'idle',
		trialsDone: 0,
		estimatedTrials,
		progress: 0,
		running: false,
		pausedForFullscreen: false,
		pausedForVisibility: false,
		fullscreenStatus: 'lost',
		lastEvent: null
	};
}

export class CanvasPresenter {
	private readonly store: ReturnType<typeof writable<PresenterState>>;
	/** Subscribe with `$presenter.state` in a component, or `get(presenter.state)` elsewhere. */
	readonly state: Readable<PresenterState>;

	private readonly ctx: CanvasRenderingContext2D;
	private size: CanvasSize;
	private readonly input: ResponseCapture;
	private readonly fullscreen: FullscreenController;

	private mode: Mode = 'idle';
	private stopped = true;
	private rafHandle: number | null = null;
	private unsubscribeFullscreen: (() => void) | null = null;

	private trial: Trial | null = null;
	private onsetMs = 0;
	private offsetMs = 0;
	private readonly frameBuf = new Float64Array(FRAME_BUF_CAPACITY);
	private frameCount = 0;
	private stimulusRgb: [number, number, number] | null = null;
	private stimulusPx: { x: number; y: number } | null = null;
	private capturedResponse: { tMs: number; source: ResponseSource } | null = null;
	private isiAnchorMs = 0;
	private restStartMs = 0;
	private trialsDoneCount = 0;
	private pausedForFullscreen = false;
	private pausedForVisibility = false;
	private pauseStartedAt: number | null = null;

	private readonly boundLoop = (now: number): void => this.loop(now);
	private readonly boundVisibility = (): void => this.onVisibilityChange();
	private readonly boundResize = (): void => this.onResize();

	constructor(private readonly opts: CanvasPresenterOptions) {
		this.store = writable<PresenterState>(initialState(opts.estimatedTrials));
		this.state = this.store;
		const prepared = prepareCanvas(opts.canvas);
		this.ctx = prepared.ctx;
		this.size = prepared.size;
		this.fullscreen = opts.fullscreen ?? createFullscreenController();
		this.input = new ResponseCapture((r) => this.onResponse(r));
	}

	// -- lifecycle --

	start(): void {
		if (!this.stopped) return;
		this.stopped = false;
		this.input.start();
		this.unsubscribeFullscreen = this.fullscreen.onChange((status) => this.onFullscreenChange(status));
		document.addEventListener('visibilitychange', this.boundVisibility);
		window.addEventListener('resize', this.boundResize);
		document.addEventListener('fullscreenchange', this.boundResize);
		this.isiAnchorMs = performance.now();
		this.patch({ running: true, fullscreenStatus: this.fullscreen.status });
		// Paint the background and fixation target at once: the patient must never face a black screen while
		// instruction audio plays, a phase starts, or the loop is paused.
		this.drawBaseFrame();
		this.advance();
		this.scheduleFrame();
	}

	/**
	 * A resize invalidates calibrated geometry. The presentation must stop rather than silently moving
	 * fixation or scoring a now-clipped stimulus as a miss.
	 */
	private onResize(): void {
		if (this.stopped) return;
		if (!this.isLiveGeometryValid()) {
			this.abort(GEOMETRY_CHANGED_ABORT);
			return;
		}
		const prepared = prepareCanvas(this.opts.canvas);
		this.size = prepared.size;
		if (this.mode === 'showing' && this.trial && this.trial.contrast !== null) {
			const t = this.trial;
			drawFrame(this.ctx, this.opts.geom, this.size, this.opts.gamma, { target: this.opts.fixationTarget, gamma: this.opts.gamma }, { xDeg: t.xDeg, yDeg: t.yDeg, contrast: t.contrast!, sizeDeg: t.sizeDeg });
		} else {
			this.drawBaseFrame();
		}
	}

	private isLiveGeometryValid(): boolean {
		if (this.opts.isGeometryValid && !this.opts.isGeometryValid()) return false;
		const liveScale = window.visualViewport?.scale;
		const scaleMatches = this.size.visualViewportScale === undefined || liveScale === undefined || Math.abs(liveScale - this.size.visualViewportScale) < 1e-9;
		const rect = this.opts.canvas.getBoundingClientRect?.();
		const canvasMatches = !rect || rect.width === 0 || rect.height === 0 || (Math.abs(rect.width - this.size.cssWidth) < 0.5 && Math.abs(rect.height - this.size.cssHeight) < 0.5);
		return (
			window.innerWidth === this.size.cssWidth &&
			window.innerHeight === this.size.cssHeight &&
			(window.devicePixelRatio || 1) === this.size.dpr &&
			scaleMatches &&
			canvasMatches &&
			this.opts.canvas.width === Math.round(this.size.cssWidth * this.size.dpr) &&
			this.opts.canvas.height === Math.round(this.size.cssHeight * this.size.dpr)
		);
	}

	/** A trial interrupted by a pause is discarded (not reported) and will be presented again after resume. */
	private abandonTrial(): void {
		this.drawBaseFrame();
		this.capturedResponse = null;
		this.mode = 'awaiting-isi';
		this.isiAnchorMs = performance.now();
	}

	/** Background + fixation target, no stimulus. */
	private drawBaseFrame(): void {
		drawFrame(this.ctx, this.opts.geom, this.size, this.opts.gamma, { target: this.opts.fixationTarget, gamma: this.opts.gamma }, null);
	}

	stop(): void {
		if (this.stopped) return;
		this.stopped = true;
		this.input.stop();
		this.unsubscribeFullscreen?.();
		this.unsubscribeFullscreen = null;
		if (!this.opts.fullscreen) this.fullscreen.dispose(); // we created it, we release it
		document.removeEventListener('visibilitychange', this.boundVisibility);
		window.removeEventListener('resize', this.boundResize);
		document.removeEventListener('fullscreenchange', this.boundResize);
		if (this.rafHandle !== null) cancelAnimationFrame(this.rafHandle);
		this.rafHandle = null;
		this.patch({ running: false });
	}

	/** Operator abort (Esc-Esc) or an unrecoverable error; distinct from a normal 'done'. */
	abort(reason: AbortReason): void {
		this.drawBaseFrame();
		this.opts.runner.abort(reason);
		this.patch({ phase: 'done' });
		this.emit({ type: 'aborted', reason });
		this.stop();
	}

	/** The operator chooses to proceed despite fullscreen being lost/unavailable. */
	continueWithoutFullscreen(): void {
		this.pausedForFullscreen = false;
		this.patch({ pausedForFullscreen: false });
	}

	// -- host callbacks for non-trial steps --

	/** Call once the instruction audio for the current `phase` event has finished playing. */
	phaseAudioDone(): void {
		if (this.mode !== 'awaiting-phase') return;
		this.isiAnchorMs = performance.now();
		this.mode = 'idle';
		this.advance();
	}

	/** Call once the pause instruction audio has been replayed and the operator resumes. */
	resumeFromPause(): void {
		if (this.mode !== 'paused') return;
		const now = performance.now();
		this.opts.runner.instructionReplayed(now);
		this.opts.runner.resume(now);
		this.isiAnchorMs = now;
		this.mode = 'idle';
		this.advance();
	}

	/** The patient/operator declines the mid-test rest offer. */
	declineRest(): void {
		if (this.mode !== 'resting') return;
		this.opts.runner.declineRest();
		this.isiAnchorMs = performance.now();
		this.mode = 'idle';
		this.advance();
	}

	/** Call once the UI's own rest countdown (e.g. 10 s) finishes. */
	finishRest(): void {
		if (this.mode !== 'resting') return;
		const end = performance.now();
		this.opts.runner.restTaken(this.restStartMs, end);
		this.isiAnchorMs = end;
		this.mode = 'idle';
		this.advance();
	}

	// -- internal state machine --

	private patch(partial: Partial<PresenterState>): void {
		this.store.update((s) => ({ ...s, ...partial }));
	}

	private emit(event: PresenterEvent): void {
		this.patch({ lastEvent: event });
	}

	private scheduleFrame(): void {
		if (this.stopped) return;
		this.rafHandle = requestAnimationFrame(this.boundLoop);
	}

	private onFullscreenChange(status: FullscreenStatus): void {
		// 'lost' pauses the test (the operator can retry or continue); 'unavailable' (iPadOS, embedded browsers)
		// is only logged, as the protocol requires, and the test runs in the window it has.
		this.pausedForFullscreen = status === 'lost';
		this.patch({ fullscreenStatus: status, pausedForFullscreen: this.pausedForFullscreen });
		this.emit({ type: 'fullscreen', status });
	}

	private onVisibilityChange(): void {
		const hidden = document.hidden;
		this.pausedForVisibility = hidden;
		this.patch({ pausedForVisibility: hidden });
		this.emit({ type: 'visibility', hidden });
	}

	private onResponse(r: InputResponse): void {
		if (
			!this.capturedResponse &&
			(this.mode === 'showing' || this.mode === 'window') &&
			r.tMs - this.onsetMs < this.trial!.windowMs
		) {
			this.capturedResponse = { tMs: r.tMs, source: r.source };
			return;
		}
		this.opts.runner.recordSpurious(r.tMs, r.source);
	}

	/** Ask the runner what to do next and enter the matching mode. */
	private advance(): void {
		const step = this.opts.runner.next();
		switch (step.type) {
			case 'trial':
				this.trial = this.opts.transformTrial ? this.opts.transformTrial(step.trial) : step.trial;
				this.mode = 'awaiting-isi';
				break;
			case 'phase':
				this.mode = 'awaiting-phase';
				this.patch({ phase: step.phase });
				this.emit({ type: 'phase', phase: step.phase });
				break;
			case 'pause': {
				const now = performance.now();
				this.opts.runner.pauseStarted(now);
				this.mode = 'paused';
				this.emit({ type: 'pause', reason: step.reason });
				break;
			}
			case 'rest_offer':
				this.restStartMs = performance.now();
				this.mode = 'resting';
				this.emit({ type: 'rest_offer' });
				break;
			case 'done':
				this.mode = 'done';
				this.patch({ phase: 'done' });
				this.emit({ type: 'done' });
				this.stop();
				break;
		}
	}

	private loop(now: number): void {
		if (this.stopped) return;
		// Belt and braces for browsers that do not emit resize for a DPR/visual-viewport change.
		if (!this.isLiveGeometryValid()) {
			this.abort(GEOMETRY_CHANGED_ABORT);
			return;
		}
		if (this.pausedForFullscreen || this.pausedForVisibility) {
			// Never leave a stimulus up across a pause, and do not let the pause consume the response window or
			// the ISI: the trial is restarted from scratch when the loop resumes.
			if (this.mode === 'showing' || this.mode === 'window') this.abandonTrial();
			this.pauseStartedAt ??= now;
			this.scheduleFrame();
			return;
		}
		if (this.pauseStartedAt !== null) {
			this.isiAnchorMs += now - this.pauseStartedAt; // the ISI waits out the pause
			this.pauseStartedAt = null;
		}
		switch (this.mode) {
			case 'awaiting-isi':
				if (now - this.isiAnchorMs >= this.trial!.isiMs) this.beginShowing(now);
				break;
			case 'showing':
				if (now - this.onsetMs >= this.opts.runner.cfg.protocol.stimulus_duration_ms) {
					this.endShowing(now);
				} else if (this.frameCount < this.frameBuf.length) {
					this.frameBuf[this.frameCount++] = now;
				}
				break;
			case 'window':
				if (this.capturedResponse || now - this.onsetMs >= this.trial!.windowMs) {
					this.finalizeTrial();
				}
				break;
			default:
				break;
		}
		this.scheduleFrame();
	}

	private beginShowing(now: number): void {
		const t = this.trial!;
		if (!this.isLiveGeometryValid() || (t.contrast !== null && !fitsOnScreen(this.opts.geom, t.xDeg, t.yDeg, t.sizeDeg / 2))) {
			this.abort(GEOMETRY_CHANGED_ABORT);
			return;
		}
		const stimulus = t.contrast === null ? null : { xDeg: t.xDeg, yDeg: t.yDeg, contrast: t.contrast, sizeDeg: t.sizeDeg };
		const rect = drawFrame(
			this.ctx,
			this.opts.geom,
			this.size,
			this.opts.gamma,
			{ target: this.opts.fixationTarget, gamma: this.opts.gamma },
			stimulus
		);
		this.onsetMs = now;
		this.frameCount = 1;
		this.frameBuf[0] = now;
		this.stimulusRgb = rect ? rect.rgb8 : null;
		this.stimulusPx = rect ? { x: rect.x, y: rect.y } : null;
		this.capturedResponse = null;
		this.mode = 'showing';
		this.opts.onTrialStart?.(t, now);
	}

	private endShowing(now: number): void {
		drawFrame(this.ctx, this.opts.geom, this.size, this.opts.gamma, { target: this.opts.fixationTarget, gamma: this.opts.gamma }, null);
		this.offsetMs = now;
		this.mode = 'window';
		if (this.capturedResponse) this.finalizeTrial();
	}

	private finalizeTrial(): void {
		let sum = 0;
		let max = 0;
		for (let i = 1; i < this.frameCount; i++) {
			const d = this.frameBuf[i] - this.frameBuf[i - 1];
			sum += d;
			if (d > max) max = d;
		}
		// Include the final visible-to-blank interval through the measured offset. Keep framesShown as
		// the number of stimulus frames; the offset timestamp is an interval endpoint, not a frame shown.
		if (this.frameCount > 0 && this.offsetMs >= this.frameBuf[this.frameCount - 1]) {
			const finalInterval = this.offsetMs - this.frameBuf[this.frameCount - 1];
			sum += finalInterval;
			if (finalInterval > max) max = finalInterval;
		}
		const n = this.frameCount;
		const outcome: TrialOutcome = {
			onsetMs: this.onsetMs,
			offsetMs: this.offsetMs,
			framesShown: this.frameCount,
			frameIntervalMeanMs: n > 0 ? sum / n : 0,
			frameIntervalMaxMs: max,
			responseMs: this.capturedResponse ? this.capturedResponse.tMs - this.onsetMs : null,
			responseSource: this.capturedResponse ? this.capturedResponse.source : null,
			xPx: this.stimulusPx ? this.stimulusPx.x : null,
			yPx: this.stimulusPx ? this.stimulusPx.y : null,
			rgbRendered: this.stimulusRgb
		};
		this.opts.runner.report(outcome);
		this.isiAnchorMs = this.capturedResponse ? this.capturedResponse.tMs : this.onsetMs + this.trial!.windowMs;
		this.trial = null;
		this.capturedResponse = null;
		this.mode = 'idle';
		this.trialsDoneCount++;
		const estimated = this.opts.estimatedTrials;
		this.patch({
			trialsDone: this.trialsDoneCount,
			progress: estimated > 0 ? Math.min(1, this.trialsDoneCount / estimated) : 0
		});
		this.advance();
	}
}

/** Convenience accessor for code (e.g. tests, the result screen) that just needs a one-off snapshot. */
export function presenterSnapshot(presenter: CanvasPresenter): PresenterState {
	return get(presenter.state);
}
