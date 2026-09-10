import type { ConfigBundle } from '../config';
import { createStaircase, staircaseContrast, staircaseResult, staircaseStep, type StaircaseResult, type StaircaseState } from '../staircase';

/** Foveal anchor (protocol 4.4): staircase in the centre gap of the fixation diamond. */
export class AnchorPhase {
	state: StaircaseState;
	constructor(private cfg: ConfigBundle) {
		this.state = createStaircase(cfg);
	}
	get done(): boolean {
		return this.state.done;
	}
	nextContrast(): number | null {
		return this.state.done ? null : staircaseContrast(this.state);
	}
	record(seen: boolean): void {
		this.state = staircaseStep(this.state, seen, this.cfg);
	}
	result(): StaircaseResult {
		return staircaseResult(this.state, this.cfg);
	}
}
