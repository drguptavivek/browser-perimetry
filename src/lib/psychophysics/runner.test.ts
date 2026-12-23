import { describe, expect, it } from 'vitest';
import { gridForEye } from './grid';
import { TestRunner, type RunnerStep } from './runner';
import type { Trial, TrialOutcome } from './types';
import { simulateTest } from './simulation/harness';
import { FIELDS } from './fixtures/fields';
import { DEFAULT_CONFIG } from './config';
import { actionSentence } from './classification';
import { realisableContrast } from './luminance';

const outcome = (t: Trial, seen: boolean): TrialOutcome => ({
	onsetMs: t.seq * 2000, offsetMs: t.seq * 2000 + 200, framesShown: 12, frameIntervalMeanMs: 16.7, frameIntervalMaxMs: 17,
	responseMs: seen ? 400 : null, responseSource: seen ? 'key' : null, xPx: 0, yPx: 0, rgbRendered: null
});

function makeRunner(seed = 1, options: Partial<ConstructorParameters<typeof TestRunner>[0]> = {}) {
	const points = gridForEye('OD');
	return new TestRunner({ eye: 'OD', ageYears: 40, points, gridVariant: '24-2', omittedPoints: [], angleOk: true, seed, ...options });
}

/** Drive the runner with a policy deciding seen/unseen per trial; returns all steps. */
function drive(runner: TestRunner, policy: (t: Trial) => boolean, onStep?: (s: RunnerStep) => void) {
	for (let i = 0; i < 10000; i++) {
		const s = runner.next();
		onStep?.(s);
		if (s.type === 'done') return;
		if (s.type === 'trial') runner.report(outcome(s.trial, policy(s.trial)));
		else if (s.type === 'pause') {
			runner.pauseStarted(0);
			runner.instructionReplayed(1);
			runner.resume(2);
		} else if (s.type === 'rest_offer') runner.declineRest();
	}
	throw new Error('runner did not finish');
}

describe('TestRunner', () => {
	it('phases run in order: demo, anchor, blindspot, main', () => {
		const r = makeRunner();
		const phases: string[] = [];
		drive(r, (t) => t.kind !== 'fp_catch' && t.kind !== 'fixation_check' && t.kind !== 'blindspot', (s) => s.type === 'phase' && phases.push(s.phase));
		expect(phases).toEqual(['demo', 'anchor', 'blindspot', 'main']);
		expect(r.done).toBe(true);
		const res = r.result();
		expect(res.tier).toBe('GREEN');
		expect(res.reliability.reliable).toBe(true);
		expect(res.blindSpotStatus).toBe('mapped');
		expect(res.points.every((p) => p.classification === 'normal')).toBe(true);
		expect(res.configVersion).toMatch(/^protocol@/);
	});

	it('after two failed demonstration attempts runs the gross field check instead of the main test', () => {
		const r = makeRunner();
		let demoCount = 0;
		const phases: string[] = [];
		drive(r, (t) => {
			if (t.kind === 'demo') demoCount++;
			return false; // never responds at all
		}, (s) => s.type === 'phase' && phases.push(s.phase));
		expect(demoCount).toBe(10);
		expect(phases).toEqual(['demo', 'gross']);
		expect(r.abortReason).toBe('demo_failed');
		expect(r.presentations.filter((p) => p.kind === 'anchor')).toHaveLength(0);
		const gross = r.presentations.filter((p) => p.kind === 'gross_check');
		expect(gross).toHaveLength(24); // 12 points x 2
		expect(gross.every((p) => p.contrast === DEFAULT_CONFIG.protocol.c_max_device && p.sizeDeg === 1.72 && p.windowMs === 2000)).toBe(true);
		expect(new Set(gross.map((p) => p.pointId)).size).toBe(12);
		expect(r.presentations.some((p) => p.kind === 'fp_catch')).toBe(true);
		const res = r.result();
		expect(res.grossField).toBe('no_signal');
		expect(res.tier).toBe('RETEST');
		expect(res.points.every((p) => p.classification === 'untested')).toBe(true);
	});

	it('does not run a partial gross check when the calibrated area cannot contain it', () => {
		const r = makeRunner(1, { grossDrawable: false });
		const phases: string[] = [];
		drive(r, () => false, (s) => s.type === 'phase' && phases.push(s.phase));
		expect(phases).toEqual(['demo']);
		expect(r.abortReason).toBe('demo_failed');
		expect(r.presentations.filter((p) => p.kind === 'gross_check')).toHaveLength(0);
		expect(r.result().grossField).toBeNull();
		expect(r.result().tier).toBe('RETEST');
	});

	it('supports one explicit linked gross recheck and never turns it into a normal field', () => {
		const r = makeRunner(1, { startWithGross: true });
		const phases: string[] = [];
		drive(r, (t) => t.kind !== 'fp_catch' && t.xDeg > 0, (s) => s.type === 'phase' && phases.push(s.phase));
		expect(phases).toEqual(['gross']);
		expect(r.abortReason).toBe('gross_recheck');
		expect(r.result().grossField).toBe('severe_loss');
		expect(r.result().tier).toBe('RED');
	});

	it('gross field check: a hemianope (misses everything on one side) is routed to RED', () => {
		const r = makeRunner();
		drive(r, (t) => {
			if (t.kind === 'fp_catch') return false;
			return t.xDeg > 0; // only the right half is seen, including demo spots
		});
		expect(r.abortReason).toBe('demo_failed');
		expect(r.result().grossField).toBe('severe_loss');
		expect(r.result().tier).toBe('RED');
	});

	it('gross field check: a patient who sees the spots but failed the demo is RETEST (task not understood)', () => {
		const r = makeRunner();
		drive(r, (t) => t.kind === 'gross_check');
		expect(r.result().grossField).toBe('task_not_understood');
		expect(r.result().tier).toBe('RETEST');
	});

	it('standard stimuli carry size 0.43 deg and a 1500 ms window', () => {
		const r = makeRunner();
		drive(r, (t) => t.kind !== 'fp_catch' && t.kind !== 'fixation_check' && t.kind !== 'blindspot');
		const stim = r.presentations.filter((p) => p.kind === 'stimulus');
		expect(stim.every((p) => p.sizeDeg === 0.43 && p.windowMs === 1500)).toBe(true);
		expect(r.result().grossField).toBeNull();
	});

	it('passes the demo on the second attempt', () => {
		const r = makeRunner();
		let demoCount = 0;
		drive(r, (t) => {
			if (t.kind === 'demo') return ++demoCount > 5;
			return t.kind !== 'fp_catch' && t.kind !== 'fixation_check' && t.kind !== 'blindspot';
		});
		expect(r.abortReason).toBeNull();
		expect(demoCount).toBe(10);
	});

	it('repeats a failed demo at the four points nearest fixation, so a tunnel field still reaches the main test (protocol 1.7.0)', () => {
		for (const eye of ['OD', 'OS'] as const) for (const central of [false, true]) {
			const r = makeRunner(3, { eye, points: gridForEye(eye, DEFAULT_CONFIG.grid, { central }), gridVariant: central ? '24-2-custom-central' : '24-2' });
			const demo: Trial[] = [];
			drive(r, (t) => {
				if (t.kind === 'demo') demo.push(t);
				return t.contrast !== null && t.kind !== 'fixation_check' && t.kind !== 'blindspot' && Math.hypot(t.xDeg, t.yDeg) < 8;
			});
			expect(r.abortReason).toBeNull();
			expect(demo).toHaveLength(10);
			expect(demo.slice(0, 5).every((t) => Math.hypot(t.xDeg, t.yDeg) >= 9)).toBe(true);
			const retry = demo.slice(5);
			expect(retry.every((t) => Math.abs(t.xDeg) === 3 && Math.abs(t.yDeg) === 3)).toBe(true);
			expect(new Set(retry.map((t) => t.pointId)).size).toBe(4);
			expect(retry.every((t, i) => i === 0 || t.pointId !== retry[i - 1].pointId)).toBe(true);
			expect(r.result().tier).toBe('RED');
		}
	});

	it('maps the blind spot to the unseen probes and falls back to the expected location', () => {
		const r = makeRunner();
		drive(r, (t) => t.kind !== 'fp_catch' && t.kind !== 'fixation_check' && !(t.kind === 'blindspot' && t.xDeg === 17.5));
		expect(r.result().blindSpotXY).toEqual({ x: 17.5, y: -1.5 });
		const r2 = makeRunner();
		drive(r2, (t) => t.kind !== 'fp_catch' && t.kind !== 'fixation_check');
		expect(r2.result().blindSpotStatus).toBe('not_found');
		expect(r2.result().blindSpotXY).toEqual({ x: 15.5, y: -1.5 });
		expect(r2.presentations.filter((p) => p.kind === 'blindspot')).toHaveLength(9);
	});

	it('pauses after 2 consecutive fixation losses and after 3 false positives; 3 pauses -> unreliable', () => {
		const r = makeRunner();
		const pauses: string[] = [];
		drive(r, (t) => t.kind !== 'blindspot', (s) => s.type === 'pause' && pauses.push(s.reason));
		expect(pauses.length).toBe(3);
		expect(new Set(pauses)).toEqual(new Set(['fixation_losses', 'false_positives']));
		expect(r.pauses).toBe(3);
		const res = r.result();
		expect(res.reliability.reliable).toBe(false);
		expect(res.reliability.reasons).toContain('too_many_pauses');
		expect(r.presentations.filter((p) => p.kind === 'instruction_replay')).toHaveLength(3);
		expect(r.presentations.filter((p) => p.kind === 'pause')).toHaveLength(3);
	});

	it('escalates a point missed twice to C_max and classifies relative / absolute', () => {
		const r = makeRunner();
		const target = 'P02';
		drive(r, (t) => {
			if (t.kind === 'fp_catch' || t.kind === 'fixation_check' || t.kind === 'blindspot') return false;
			if (t.pointId === target && t.kind === 'stimulus') return t.classificationPass === 'cmax';
			return true;
		});
		const rows = r.presentations.filter((p) => p.pointId === target && p.kind === 'stimulus');
		expect(rows.map((p) => p.classificationPass)).toEqual(['screen1', 'screen2', 'cmax']);
		expect(rows[2].contrast).toBe(DEFAULT_CONFIG.protocol.c_max_device);
		expect(r.result().points.find((p) => p.pointId === target)!.classification).toBe('relative');
		expect(r.result().tier).toBe('GREEN');
	});

	it('re-presents a seen point whose neighbours include two misses (lucky-hit guard)', () => {
		const r = makeRunner();
		const misses = new Set(['P05', 'P07']); // (-15,15) and (-3,15): both neighbours of P06 (-9,15)
		drive(r, (t) => {
			if (t.kind === 'fp_catch' || t.kind === 'fixation_check' || t.kind === 'blindspot') return false;
			if (t.kind === 'stimulus' && misses.has(t.pointId!)) return false;
			return true;
		});
		const p06 = r.presentations.filter((p) => p.pointId === 'P06' && p.kind === 'stimulus');
		expect(p06.length).toBe(2);
		expect(p06[1].passNumber).toBe(2);
		expect(r.result().points.find((p) => p.pointId === 'P06')!.classification).toBe('normal');
		expect(r.result().points.filter((p) => p.classification === 'absolute').map((p) => p.pointId).sort()).toEqual(['P05', 'P07']);
		expect(r.result().tier).toBe('AMBER'); // two separate absolute points
	});

	it('delivers the full configured increment for every FN catch, including near-ceiling screening points', () => {
		const r = makeRunner();
		drive(r, (t) => !['fp_catch', 'fixation_check', 'blindspot'].includes(t.kind));
		const catches = r.presentations.filter((p) => p.kind === 'fn_check');
		expect(catches.length).toBeGreaterThan(0);
		for (const trial of catches) {
			const screen = r.presentations.find((p) => p.kind === 'stimulus' && p.pointId === trial.pointId)!;
			expect(Math.log10(trial.contrast! / screen.contrast!)).toBeCloseTo(DEFAULT_CONFIG.protocol.reliability_trials.fn_check_increment_log, 8);
		}
	});

	it('removes a point from FN eligibility after a later contradictory screening miss', () => {
		const r = makeRunner();
		const neighbours = new Set(['P05', 'P07']);
		let p06MissedInPass2 = false;
		drive(r, (t) => {
			if (t.kind === 'fp_catch' || t.kind === 'fixation_check' || t.kind === 'blindspot') return false;
			if (t.kind !== 'stimulus') return true;
			if (neighbours.has(t.pointId!)) return false;
			if (t.pointId === 'P06' && t.passNumber === 2) {
				p06MissedInPass2 = true;
				return false;
			}
			return true;
		});
		expect(p06MissedInPass2).toBe(true);
		const p06Miss = r.presentations.find((p) => p.pointId === 'P06' && p.kind === 'stimulus' && p.passNumber === 2 && p.responseMs === null);
		expect(p06Miss).toBeDefined();
		expect(r.presentations.some((p) => p.kind === 'fn_check' && p.pointId === 'P06' && p.seq > p06Miss!.seq)).toBe(false);
	});

	it('offers a rest once, midway through pass 1', () => {
		const r = makeRunner();
		let offers = 0;
		let stimAtOffer = -1;
		drive(r, (t) => t.kind === 'stimulus' || t.kind === 'demo' || t.kind === 'anchor' || t.kind === 'fn_check', (s) => {
			if (s.type === 'rest_offer') {
				offers++;
				stimAtOffer = r.presentations.filter((p) => p.kind === 'stimulus').length;
			}
		});
		expect(offers).toBe(1);
		expect(stimAtOffer).toBe(27);
	});

	it('is deterministic for a given seed', () => {
		const a = simulateTest({ field: FIELDS.arcuate, seed: 42 });
		const b = simulateTest({ field: FIELDS.arcuate, seed: 42 });
		expect(a.runner.presentations).toEqual(b.runner.presentations);
		expect(a.result).toEqual(b.result);
	});

	it('anchor: a lapse on the first central spot no longer defines the eye (warm-up, protocol 1.6.0)', () => {
		const r = makeRunner();
		let anchorSeen = 0;
		// The patient blinks on the very first anchor spot, then behaves like a normal fovea (threshold C 0.15).
		drive(r, (t) => {
			if (t.kind === 'anchor') return anchorSeen++ === 0 ? false : t.contrast! >= 0.15;
			return !['fp_catch', 'fixation_check', 'blindspot'].includes(t.kind);
		});
		const res = r.result();
		expect(res.anchorStatus).toBe('ok');
		expect(res.cF).toBeGreaterThan(0.1);
		expect(res.cF).toBeLessThan(0.4);
		expect(res.anchorPresentations).toBe(r.presentations.filter((p) => p.kind === 'anchor').length);
	});

	it('anchor: a high result is repeated once; high on both attempts stays high and caveats a GREEN', () => {
		const r = makeRunner();
		// Central spots are seen only above C = 3 (dense central loss or media opacity); the periphery is seen.
		drive(r, (t) => {
			if (t.kind === 'anchor') return t.contrast! >= 3;
			return !['fp_catch', 'fixation_check', 'blindspot'].includes(t.kind);
		});
		const res = r.result();
		expect(res.anchorStatus).toBe('high');
		const anchorRows = r.presentations.filter((p) => p.kind === 'anchor');
		expect(res.anchorPresentations).toBe(anchorRows.length);
		// Two attempts: the second staircase restarts at the start contrast after the first converged high.
		const restarts = anchorRows.filter((p, i) => i > 0 && Math.abs(p.contrast! - anchorRows[0].contrast!) < 1e-9 && Math.abs(anchorRows[i - 1].contrast! - anchorRows[0].contrast!) > 1e-9);
		expect(restarts.length).toBeGreaterThanOrEqual(1);
		// Each attempt needs at least the two warm-up misses plus four fine-step responses to bracket at the top.
		expect(res.anchorPresentations).toBeGreaterThanOrEqual(12);
		expect(res.tier).toBe('GREEN');
		expect(actionSentence(res.tier, res.abortReason, res.grossField, res.anchorStatus)).toMatch(/moderate loss not excluded/);
	});

	it('anchor presents contrasts the 8-bit panel can render at the session gamma', () => {
		const r = makeRunner(1, { gamma: 2.2 });
		drive(r, (t) => (t.kind === 'anchor' ? t.contrast! >= 0.15 : !['fp_catch', 'fixation_check', 'blindspot'].includes(t.kind)));
		const bg = DEFAULT_CONFIG.protocol.background_fraction;
		const bgShown = Math.pow(Math.round(Math.pow(bg, 1 / 2.2) * 255) / 255, 2.2);
		for (const p of r.presentations.filter((q) => q.kind === 'anchor')) {
			// The recorded contrast corresponds exactly to an 8-bit drive value on the rendered background.
			const code = Math.pow(bgShown * (1 + p.contrast!), 1 / 2.2) * 255;
			expect(Math.abs(code - Math.round(code))).toBeLessThan(1e-6);
			expect(Math.abs(Math.log10(p.contrast! / realisableContrast(p.contrast!, 2.2, bg)))).toBeLessThan(0.03);
		}
	});

	it('records spurious responses and abort reasons', () => {
		const r = makeRunner();
		r.recordSpurious(123, 'key');
		r.next();
		r.abort('fullscreen_lost');
		expect(r.spurious).toHaveLength(1);
		expect(r.result().abortReason).toBe('fullscreen_lost');
		expect(r.next().type).toBe('done');
	});
});
