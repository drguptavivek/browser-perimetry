import type { ConfigBundle } from '../config';
import type { Rng } from '../rng';
import type { EyePoint } from '../types';

/** Demonstration (protocol 4.3): 5 high-contrast stimuli at mid-eccentricity; >= 4 hits to proceed, one repeat allowed. */
export class DemoPhase {
	private queue: EyePoint[] = [];
	private hits = 0;
	private shown = 0;
	attempt = 0;
	done = false;
	failed = false;

	constructor(
		private points: readonly EyePoint[],
		private cfg: ConfigBundle,
		private rng: Rng
	) {
		this.startAttempt();
	}

	private startAttempt(): void {
		const d = this.cfg.protocol.demo;
		this.attempt++;
		this.hits = 0;
		this.shown = 0;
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

	get contrast(): number {
		return this.cfg.protocol.demo.contrast;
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
