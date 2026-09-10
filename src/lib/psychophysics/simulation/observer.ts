/**
 * Simulated observer: a per-point log-contrast threshold map plus response noise.
 * p(seen | C) = guess + (1 - guess - lapse) * Phi((log C - log T) / sigma)
 */
import type { Rng } from '../rng';
import type { Trial } from '../types';

export interface ObserverParams {
	/** log10 threshold contrast per point id; +Infinity means absolute defect. */
	logThresholdByPoint: Map<string, number>;
	/** Foveal log10 threshold (for the anchor staircase). */
	fovealLogThreshold: number;
	/** Psychometric slope in log10 units (std dev of the cumulative normal). */
	sigma: number;
	/** Probability of responding to a blank. */
	falsePositiveRate: number;
	/** Probability of missing a clearly visible stimulus. */
	lapseRate: number;
	/** Probability of responding to a stimulus inside the true blind spot (proxy for fixation loss). */
	fixationLossRate: number;
	/** True blind-spot centre in screen-frame degrees and its radius. */
	blindSpot: { x: number; y: number; radius: number };
	/** Response latency distribution (ms). */
	latencyMeanMs: number;
	latencySdMs: number;
	/** Threshold (log10 C) for locations without a grid id (blind-spot probes, demo uses ids). */
	offGridLogThreshold: number;
	/** Threshold reduction (log10 units) for the size V-equivalent spot relative to size III (spatial summation). */
	largeStimulusGainLog?: number;
	/** Log threshold lookup by (x, y) for trials without a grid id, e.g. gross-check points or displaced stimuli. */
	logThresholdAt?: (x: number, y: number) => number | undefined;
	/** Lapse rate as a function of trial index (fatigue); overrides lapseRate when given. */
	lapseRateAt?: (trialIndex: number) => number;
	/** Latency distribution as a function of trial index (fatigue / learning). */
	latencyAt?: (trialIndex: number) => { meanMs: number; sdMs: number };
	/** Fixation instability: eye position jitter (sd, deg) applied to every trial. */
	fixationJitterSdDeg?: number;
	/** Probability that a trial coincides with a saccade away from fixation, and its amplitude (deg). */
	saccadeProbability?: number;
	saccadeAmplitudeDeg?: number;
	/** Probability per trial of an extra press outside any response window (anxious / trigger-happy). */
	spuriousPressRate?: number;
}

export function normalCdf(z: number): number {
	// Abramowitz & Stegun 7.1.26 approximation of erf.
	const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
	const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
	return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

export function gaussian(rng: Rng, mean: number, sd: number): number {
	const u = Math.max(rng.next(), 1e-12);
	const v = rng.next();
	return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class SimulatedObserver {
	/** Number of trials responded to so far (drives fatigue functions). */
	trialIndex = 0;
	/** Whether the last trial coincided with an eye displacement (for diagnostics). */
	lastDisplacement: { dx: number; dy: number } = { dx: 0, dy: 0 };

	constructor(
		readonly params: ObserverParams,
		private rng: Rng
	) {}

	private inBlindSpot(x: number, y: number): boolean {
		const b = this.params.blindSpot;
		return Math.hypot(x - b.x, y - b.y) <= b.radius;
	}

	/** Eye displacement for this trial: gaussian jitter plus an occasional saccade. */
	private displacement(): { dx: number; dy: number } {
		const p = this.params;
		let dx = 0,
			dy = 0;
		if (p.fixationJitterSdDeg) {
			dx += gaussian(this.rng, 0, p.fixationJitterSdDeg);
			dy += gaussian(this.rng, 0, p.fixationJitterSdDeg);
		}
		if (p.saccadeProbability && this.rng.next() < p.saccadeProbability) {
			const angle = this.rng.range(0, 2 * Math.PI);
			const amp = p.saccadeAmplitudeDeg ?? 5;
			dx += amp * Math.cos(angle);
			dy += amp * Math.sin(angle);
		}
		return { dx, dy };
	}

	/** Threshold at a retinal location: exact grid id when the eye is steady, nearest grid point otherwise. */
	private thresholdFor(trial: Trial, x: number, y: number, displaced: boolean): number {
		const p = this.params;
		if (trial.kind === 'anchor' && !displaced) return p.fovealLogThreshold;
		if (!displaced && trial.pointId && p.logThresholdByPoint.has(trial.pointId)) return p.logThresholdByPoint.get(trial.pointId)!;
		const t = p.logThresholdAt?.(x, y);
		if (t !== undefined) return t;
		if (Math.hypot(x, y) < 2) return p.fovealLogThreshold;
		return p.offGridLogThreshold;
	}

	/** Returns response latency in ms, or null for no response, given a trial and the response window. */
	respond(trial: Trial, windowMs: number): number | null {
		const p = this.params;
		const i = this.trialIndex++;
		const lapse = p.lapseRateAt ? p.lapseRateAt(i) : p.lapseRate;
		const { dx, dy } = this.displacement();
		this.lastDisplacement = { dx, dy };
		const displaced = Math.hypot(dx, dy) > 0.5;
		// Retinal position of the stimulus relative to where the eye is actually pointing.
		const rx = trial.xDeg - dx;
		const ry = trial.yDeg - dy;
		let prob: number;
		if (trial.contrast === null) {
			prob = p.falsePositiveRate;
		} else if (this.inBlindSpot(rx, ry)) {
			prob = p.fixationLossRate;
		} else {
			let logT = this.thresholdFor(trial, rx, ry, displaced);
			if (trial.sizeDeg > 1 && logT !== Infinity) logT -= p.largeStimulusGainLog ?? 0.6;
			const detect = logT === Infinity ? 0 : normalCdf((Math.log10(trial.contrast) - logT) / p.sigma);
			prob = p.falsePositiveRate + (1 - p.falsePositiveRate - lapse) * detect;
		}
		if (this.rng.next() >= prob) return null;
		const lat = p.latencyAt ? p.latencyAt(i) : { meanMs: p.latencyMeanMs, sdMs: p.latencySdMs };
		const latency = Math.max(120, gaussian(this.rng, lat.meanMs, lat.sdMs));
		return latency < windowMs ? Math.round(latency) : null;
	}

	/** Whether the observer makes an extra press outside any window on this trial. */
	spuriousPress(): boolean {
		return !!this.params.spuriousPressRate && this.rng.next() < this.params.spuriousPressRate;
	}
}
