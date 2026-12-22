import type { ConfigBundle } from '../config';
import { realisableContrast } from '../luminance';
import { createStaircase, staircaseContrast, staircaseResult, staircaseStep, type StaircaseResult, type StaircaseState } from '../staircase';

/**
 * Foveal anchor (protocol 4.4): staircase in the centre gap of the fixation diamond.
 * Presents the contrast the display can actually render at the session gamma (8-bit quantisation), and
 * records that value, so the anchor is computed from what was shown. A `high` anchor is repeated once
 * (`anchor.repeat_when_high`); the repeat's result replaces the first, so a final `high` status means the
 * anchor was high on both attempts.
 */
export class AnchorPhase {
	state: StaircaseState;
	attempts = 1;
	private presentationsBefore = 0;
	private pending: number | null = null;

	constructor(
		private cfg: ConfigBundle,
		private gamma = 2.2
	) {
		this.state = createStaircase(cfg);
	}

	private shouldRepeat(): boolean {
		const a = this.cfg.protocol.anchor;
		return !!a.repeat_when_high && this.attempts < 2 && staircaseResult(this.state, this.cfg).status === 'high';
	}

	get done(): boolean {
		return this.state.done && !this.shouldRepeat();
	}

	/** Contrast to present next (already quantised to the display), or null when the phase is complete. */
	nextContrast(): number | null {
		if (this.state.done && this.shouldRepeat()) {
			this.presentationsBefore += this.state.presentations;
			this.attempts++;
			this.state = createStaircase(this.cfg);
		}
		if (this.state.done) return null;
		const nominal = staircaseContrast(this.state);
		const a = this.cfg.protocol.anchor;
		this.pending = a.quantise_to_display ? realisableContrast(nominal, this.gamma, this.cfg.protocol.background_fraction) : nominal;
		return this.pending;
	}

	record(seen: boolean): void {
		const presented = this.pending ?? staircaseContrast(this.state);
		this.pending = null;
		this.state = staircaseStep(this.state, seen, this.cfg, Math.log10(presented));
	}

	/** Result of the last attempt; presentations counts every attempt. */
	result(): StaircaseResult {
		const r = staircaseResult(this.state, this.cfg);
		return { ...r, presentations: r.presentations + this.presentationsBefore };
	}
}
