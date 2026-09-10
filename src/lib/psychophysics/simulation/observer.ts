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
	/** Log threshold lookup by (x, y) for trials without a grid id, e.g. gross-check points. */
	logThresholdAt?: (x: number, y: number) => number | undefined;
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
	constructor(
		readonly params: ObserverParams,
		private rng: Rng
	) {}

	private inBlindSpot(x: number, y: number): boolean {
		const b = this.params.blindSpot;
		return Math.hypot(x - b.x, y - b.y) <= b.radius;
	}

	/** Returns response latency in ms, or null for no response, given a trial and the response window. */
	respond(trial: Trial, windowMs: number): number | null {
		const p = this.params;
		let prob: number;
		if (trial.contrast === null) {
			prob = p.falsePositiveRate;
		} else if (this.inBlindSpot(trial.xDeg, trial.yDeg)) {
			prob = p.fixationLossRate;
		} else {
			let logT: number;
			if (trial.kind === 'anchor') logT = p.fovealLogThreshold;
			else if (trial.pointId && p.logThresholdByPoint.has(trial.pointId)) logT = p.logThresholdByPoint.get(trial.pointId)!;
			else logT = p.logThresholdAt?.(trial.xDeg, trial.yDeg) ?? p.offGridLogThreshold;
			if (trial.sizeDeg > 1 && logT !== Infinity) logT -= p.largeStimulusGainLog ?? 0.6;
			const detect = logT === Infinity ? 0 : normalCdf((Math.log10(trial.contrast) - logT) / p.sigma);
			prob = p.falsePositiveRate + (1 - p.falsePositiveRate - p.lapseRate) * detect;
		}
		if (this.rng.next() >= prob) return null;
		const latency = Math.max(120, gaussian(this.rng, p.latencyMeanMs, p.latencySdMs));
		return latency < windowMs ? Math.round(latency) : null;
	}
}
