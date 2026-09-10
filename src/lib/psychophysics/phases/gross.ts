import type { ConfigBundle } from '../config';
import { eyeX, quadrantOf } from '../grid';
import type { Rng } from '../rng';
import { orderWithQuadrantConstraint } from '../scheduler';
import type { Eye, EyePoint, Quadrant } from '../types';

export interface GrossTrialSpec {
	kind: 'gross_check' | 'fp_catch';
	point: EyePoint | null;
	x: number;
	y: number;
	contrast: number | null;
	sizeDeg: number;
	windowMs: number;
}

/**
 * Gross field check (protocol decision log, 2026-09-11). Runs only after the demonstration has failed twice.
 * Twelve coarse points at C_max with a constant Goldmann V-equivalent spot (1.72 deg), each presented twice,
 * randomised with the quadrant rule, with blank catches interleaved. Its purpose is to separate severe,
 * spatially coherent field loss from a patient who did not understand the task. Classification is done from
 * the presentation rows by classifyGrossField() so the server can reprocess it.
 */
export class GrossPhase {
	readonly points: EyePoint[];
	private queue: EyePoint[];
	private pending: GrossTrialSpec | null = null;
	done = false;

	constructor(
		eye: Eye,
		private cfg: ConfigBundle,
		private rng: Rng
	) {
		const g = cfg.protocol.gross_field;
		this.points = g.points_od_frame.map(([xOd, y], i) => {
			const x = eyeX(eye, xOd);
			return { id: `G${String(i + 1).padStart(2, '0')}`, x, y, eccentricity: Math.hypot(x, y), quadrant: quadrantOf(x, y), hemifield: y > 0 ? 'upper' : 'lower' };
		});
		// Two presentations per point, interleaved: shuffle two independent quadrant-constrained orders.
		const order1 = orderWithQuadrantConstraint(this.points, rng);
		const lastQ: Quadrant | null = order1[order1.length - 1]?.quadrant ?? null;
		const order2 = orderWithQuadrantConstraint(this.points, rng, lastQ);
		this.queue = [...order1, ...order2];
		for (let k = 2; k < g.presentations_per_point; k++) this.queue.push(...orderWithQuadrantConstraint(this.points, rng, this.queue[this.queue.length - 1].quadrant));
	}

	nextTrial(): GrossTrialSpec | null {
		if (this.done || this.pending) return this.pending;
		const g = this.cfg.protocol.gross_field;
		if (this.queue.length === 0) {
			this.done = true;
			return null;
		}
		if (this.rng.next() < g.fp_catch_rate) {
			this.pending = { kind: 'fp_catch', point: null, x: 0, y: 0, contrast: null, sizeDeg: g.stimulus_diameter_deg, windowMs: g.response_window_ms };
		} else {
			const p = this.queue.shift()!;
			this.pending = { kind: 'gross_check', point: p, x: p.x, y: p.y, contrast: this.cfg.protocol.c_max_device, sizeDeg: g.stimulus_diameter_deg, windowMs: g.response_window_ms };
		}
		return this.pending;
	}

	record(): void {
		this.pending = null;
	}
}
