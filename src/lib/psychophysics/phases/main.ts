import type { ConfigBundle } from '../config';
import { neighbourIds } from '../grid';
import type { Rng } from '../rng';
import { orderWithQuadrantConstraint, takeNextDifferentQuadrant } from '../scheduler';
import { raiseContrast, type ScreeningLevel } from '../screening';
import type { ClassificationPass, EyePoint, PresentationKind, Quadrant } from '../types';

export interface MainTrialSpec {
	kind: PresentationKind;
	point: EyePoint | null;
	x: number;
	y: number;
	contrast: number | null;
	passNumber: number;
	classificationPass: ClassificationPass;
}

interface PointState {
	point: EyePoint;
	screenMisses: number;
	screenSeen: boolean;
	screenPresentations: number;
	cmaxResult: boolean | null;
	queued: boolean;
}

/**
 * Main screening test (protocol 4.6).
 * Pass 1: every point once at its screening level, randomised, consecutive stimuli in different quadrants.
 * Pass 2: missed points again at the screening level; missed twice -> C_max. Points seen in pass 1 whose
 * 8-neighbours include >= 2 misses are also re-presented (a single lucky hit is re-checked); such a point
 * also needs two screening misses before escalation to C_max.
 * Reliability trials interleave at the configured fixation, blank-catch and false-negative rates.
 */
export class MainPhase {
	private states = new Map<string, PointState>();
	private pass1Queue: EyePoint[];
	private pass2Queue: EyePoint[] = [];
	private cmaxQueue: EyePoint[] = [];
	private lastQuadrant: Quadrant | null = null;
	private trialsSinceFixationCheck = 0;
	private nextFixationGap: number;
	private pending: MainTrialSpec | null = null;
	private pass1Presented = 0;
	private restOffered = false;
	pass: 1 | 2 = 1;
	done = false;
	readonly seenIds = new Set<string>();

	constructor(
		private points: readonly EyePoint[],
		private levels: Map<string, ScreeningLevel>,
		private blindSpot: { x: number; y: number },
		private cfg: ConfigBundle,
		private rng: Rng
	) {
		for (const p of points) {
			this.states.set(p.id, { point: p, screenMisses: 0, screenSeen: false, screenPresentations: 0, cmaxResult: null, queued: false });
		}
		this.pass1Queue = orderWithQuadrantConstraint(points, rng);
		this.nextFixationGap = this.drawFixationGap();
	}

	private drawFixationGap(): number {
		const r = this.cfg.protocol.reliability_trials;
		return this.rng.int(r.fixation_check_gap_min, r.fixation_check_gap_max);
	}

	/** True once half of pass 1 has been presented (the presenter may offer a rest). Fires once. */
	takeRestOffer(): boolean {
		if (this.restOffered || this.pass !== 1) return false;
		if (this.pass1Presented < Math.floor(this.points.length / 2)) return false;
		this.restOffered = true;
		return true;
	}

	private stimulusFor(point: EyePoint): MainTrialSpec {
		const st = this.states.get(point.id)!;
		st.queued = false;
		if (st.screenMisses >= 2) {
			return { kind: 'stimulus', point, x: point.x, y: point.y, contrast: this.cfg.protocol.c_max_device, passNumber: 2, classificationPass: 'cmax' };
		}
		const level = this.levels.get(point.id)!;
		const n = st.screenPresentations + 1;
		// Note: a point whose screening level is already clamped at C_max still receives the full sequence
		// (screen, screen, C_max) before it can be called absolute. The third presentation is at the same
		// contrast, but it buys specificity: three independent misses are required, not two.
		const cp: ClassificationPass = n === 1 ? 'screen1' : n === 2 ? 'screen2' : 'screen3';
		return { kind: 'stimulus', point, x: point.x, y: point.y, contrast: level.contrast, passNumber: this.pass, classificationPass: cp };
	}

	private nextStimulus(): MainTrialSpec | null {
		if (this.pass === 1) {
			const p = this.pass1Queue.shift();
			if (p) return this.stimulusFor(p);
			this.beginPass2();
		}
		// Pass 2: prefer the screening-repeat queue, but honour the quadrant rule across both queues.
		const p2Other = this.pass2Queue.some((p) => p.quadrant !== this.lastQuadrant);
		const cmOther = this.cmaxQueue.some((p) => p.quadrant !== this.lastQuadrant);
		if (this.pass2Queue.length && (p2Other || !cmOther)) return this.stimulusFor(takeNextDifferentQuadrant(this.pass2Queue, this.lastQuadrant, this.rng)!);
		if (this.cmaxQueue.length) return this.stimulusFor(takeNextDifferentQuadrant(this.cmaxQueue, this.lastQuadrant, this.rng)!);
		return null;
	}

	private beginPass2(): void {
		this.pass = 2;
		const missedIds = new Set([...this.states.values()].filter((s) => s.screenMisses > 0).map((s) => s.point.id));
		const minNeighbourMisses = this.cfg.protocol.pass2.lucky_hit_neighbour_misses;
		for (const s of this.states.values()) {
			if (s.screenMisses > 0) {
				this.enqueue(s);
				continue;
			}
			const missedNeighbours = neighbourIds(s.point, this.points, this.cfg.grid.spacing_deg).filter((id) => missedIds.has(id)).length;
			if (missedNeighbours >= minNeighbourMisses) this.enqueue(s);
		}
	}

	private enqueue(s: PointState): void {
		if (s.queued) return;
		s.queued = true;
		if (s.screenMisses >= 2) this.cmaxQueue.push(s.point);
		else this.pass2Queue.push(s.point);
	}

	/**
	 * False-negative checks are only useful when the patient has shown a stable response at the
	 * screening level and there is a genuinely brighter level to present.  In particular, do not
	 * reuse a point after a later screening miss: that would turn a contradictory response into a
	 * false-negative failure and make a real defect look like inattention.
	 */
	private fnEligible(): PointState[] {
		const increment = this.cfg.protocol.reliability_trials.fn_check_increment_log;
		return [...this.states.values()].filter((s) => {
			if (!s.screenSeen || s.screenMisses > 0 || s.cmaxResult !== null || s.screenPresentations === 0) return false;
			const level = this.levels.get(s.point.id);
			if (!level || !Number.isFinite(level.contrast) || !Number.isFinite(increment) || increment <= 0) return false;
			// raiseContrast() clamps at C_max.  A clamped result is not a deliverable FN stimulus.
			const raised = level.contrast * Math.pow(10, increment);
			return raised > level.contrast + 1e-9 && raised <= this.cfg.protocol.c_max_device + 1e-9;
		});
	}

	nextTrial(): MainTrialSpec | null {
		if (this.done || this.pending) return this.pending;
		const r = this.cfg.protocol.reliability_trials;
		let spec: MainTrialSpec | null = null;
		if (this.trialsSinceFixationCheck >= this.nextFixationGap) {
			spec = { kind: 'fixation_check', point: null, x: this.blindSpot.x, y: this.blindSpot.y, contrast: this.cfg.protocol.c_max_device, passNumber: this.pass, classificationPass: null };
		} else {
			const draw = this.rng.next();
			if (draw < r.fp_catch_rate) {
				spec = { kind: 'fp_catch', point: null, x: 0, y: 0, contrast: null, passNumber: this.pass, classificationPass: null };
			} else if (draw < r.fp_catch_rate + r.fn_check_rate) {
				const eligible = this.fnEligible();
				if (eligible.length > 0) {
					const st = this.rng.pick(eligible);
					const pt = st.point;
					spec = { kind: 'fn_check', point: pt, x: pt.x, y: pt.y, contrast: raiseContrast(this.levels.get(pt.id)!.contrast, r.fn_check_increment_log, this.cfg), passNumber: this.pass, classificationPass: null };
				}
			}
		}
		if (!spec) {
			spec = this.nextStimulus();
			if (!spec) {
				// No stimuli left; the phase is complete regardless of pending reliability slots.
				this.done = true;
				return null;
			}
		}
		this.pending = spec;
		return spec;
	}

	record(seen: boolean): void {
		const spec = this.pending;
		if (!spec) throw new Error('record() without a pending trial');
		this.pending = null;
		if (spec.kind === 'fixation_check') {
			this.trialsSinceFixationCheck = 0;
			this.nextFixationGap = this.drawFixationGap();
		} else {
			this.trialsSinceFixationCheck++;
		}
		if (spec.kind !== 'stimulus' || !spec.point) return;
		const st = this.states.get(spec.point.id)!;
		this.lastQuadrant = spec.point.quadrant;
		if (spec.passNumber === 1) this.pass1Presented++;
		if (spec.classificationPass === 'cmax') {
			st.cmaxResult = seen;
			return;
		}
		st.screenPresentations++;
		if (seen) {
			st.screenSeen = true;
			this.seenIds.add(spec.point.id);
		} else {
			st.screenMisses++;
			// A later miss invalidates the point as a stable FN catch candidate.
			this.seenIds.delete(spec.point.id);
			if (this.pass === 2) this.enqueue(st);
		}
	}
}
