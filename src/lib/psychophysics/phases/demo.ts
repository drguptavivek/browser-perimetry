import type { ConfigBundle } from '../config';
import type { Rng } from '../rng';
import { demoContrast } from '../screening';
import type { EyePoint } from '../types';

/**
 * Demonstration (protocol 4.3): 5 high-contrast stimuli at mid-eccentricity; >= 4 hits to proceed, one repeat
 * allowed. The repeat uses the four standard points nearest fixation (3, 3): the practice tests understanding, and an eye with
 * severe peripheral loss can understand the task without seeing the mid-periphery (protocol 1.7.0).
 * The contrast is age-scaled (`demoContrast`): a comprehension check must be comfortably visible to an
 * older eye with a little media haze, not just to a young one.
 */
export class DemoPhase {
	private queue: EyePoint[] = [];
	private hits = 0;
	private shown = 0;
	attempt = 0;
	done = false;
	failed = false;
	readonly contrast: number;

	constructor(
		private points: readonly EyePoint[],
		ageYears: number,
		private cfg: ConfigBundle,
		private rng: Rng
	) {
		this.contrast = demoContrast(ageYears, cfg);
		this.startAttempt();
	}

	private startAttempt(): void {
		const d = this.cfg.protocol.demo;
		this.attempt++;
		this.hits = 0;
		this.shown = 0;
		if (this.attempt > 1) {
			const central = this.rng.shuffle(this.points.filter((p) => p.eccentricity >= d.retry_eccentricity_min_deg && p.eccentricity <= d.retry_eccentricity_max_deg));
			if (central.length) {
				// Fewer points than presentations: start again from the first, so no point is shown twice in a row.
				this.queue = Array.from({ length: d.count }, (_, i) => central[i % central.length]);
				return;
			}
		}
		let pool = this.points.filter((p) => p.eccentricity >= d.eccentricity_min_deg && p.eccentricity <= d.eccentricity_max_deg);
		if (pool.length < d.count) pool = this.points.slice();
		// Random, but spread across quadrants so that a focal defect in one quadrant cannot by itself fail the demo.
		const shuffled = this.rng.shuffle(pool);
		const chosen: EyePoint[] = [];
		const usedQuadrants = new Set<string>();
		for (const p of shuffled) {
			if (chosen.length >= d.count) break;
			if (!usedQuadrants.has(p.quadrant)) {
				usedQuadrants.add(p.quadrant);
				chosen.push(p);
			}
		}
		for (const p of shuffled) {
			if (chosen.length >= d.count) break;
			if (!chosen.includes(p)) chosen.push(p);
		}
		this.queue = this.rng.shuffle(chosen);
	}

	nextPoint(): EyePoint | null {
		if (this.done) return null;
		return this.queue.shift() ?? null;
	}

	record(seen: boolean): void {
		this.shown++;
		if (seen) this.hits++;
		const d = this.cfg.protocol.demo;
		if (this.shown < d.count) return;
		if (this.hits >= d.min_correct) {
			this.done = true;
		} else if (this.attempt >= d.max_attempts) {
			this.done = true;
			this.failed = true;
		} else {
			this.startAttempt();
		}
	}
}
