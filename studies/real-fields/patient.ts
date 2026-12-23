/** A simulated patient with a real field, taking a test run by any version of the protocol engine. */
import { expectedBlindSpot } from './.work/engine/psychophysics/grid';
import { createRng } from './.work/engine/psychophysics/rng';
import { SimulatedObserver, type ObserverParams } from './.work/engine/psychophysics/simulation/observer';
import { PERSONAS } from './.work/engine/psychophysics/simulation/personas';
import { centralFour, ids, mean, points, sorted, type EyeRecord } from './fields';

export type Persona = 'typical' | 'fatigued';
export type Mapping = 'direct' | 'aligned';
/** dB added when Humphrey sensitivity is converted to contrast on our screen (docs/scientific-basis.md section 5). */
export const SHIFT: Record<Mapping, number> = { direct: 0, aligned: 4.7 };

export function testEye(Runner: any, cfg: any, e: EyeRecord, o: { persona: Persona; shift: number; gap: number; seed: number; isNormal: boolean; behaviour?: Partial<ObserverParams>; spread?: number; hunting?: number; eager?: number; late?: number; haze?: number; tested?: typeof points }) {
	// 0 dB is 3183 cd/m2 on 10 cd/m2, a contrast of 318 (log 2.503).
	const toLog = (db: number) => 2.503 - (db - o.shift) / 10, toDb = (log: number) => (2.503 - log) * 10 + o.shift;
	const byPoint = new Map(Object.keys(e.db).map((p) => [p, e.db[p] <= 0 ? Infinity : toLog(e.db[p])]));
	const c4 = centralFour.map((p) => e.db[p]);
	// The 24-2 data have no foveal value: central points + gap + between-eye spread. A glaucoma eye may have lost some central points.
	const fovea = toLog((o.isNormal ? mean(sorted(c4)) : Math.min(Math.max(...c4), mean(sorted(c4)) + 2)) + o.gap + 0.85 * e.z);
	const observer = new SimulatedObserver(
		{
			latencyMeanMs: 0, latencySdMs: 0, sigma: 0, falsePositiveRate: 0, lapseRate: 0, fixationLossRate: 0, fixationJitterSdDeg: 0.5,
			...PERSONAS[o.persona].params,
			...o.behaviour,
			logThresholdByPoint: byPoint, fovealLogThreshold: fovea, offGridLogThreshold: byPoint.get('P27')!, blindSpot: { ...expectedBlindSpot('OD'), radius: 2.6 },
			// Henson 2000, combined coefficients as used by the OPI: responses vary more where sensitivity is low. Haze (dB) lowers sensitivity without this.
			sigmaFor: (log) => ((o.spread ?? 1) * Math.min(6, Math.exp(-0.081 * (toDb(log) + (o.haze ?? 0)) + 3.27))) / 10,
			logThresholdAt: (x, y) => {
				let d0 = 4.5, id = '';
				for (const q of points) { const d = Math.hypot(q.x - x, q.y - y); if (d <= d0) { d0 = d; id = q.id; } }
				return id ? byPoint.get(id) : undefined;
			}
		},
		createRng(o.seed ^ 0x9e3779b9)
	);
	const test = new Runner({ eye: 'OD', ageYears: e.age, points: o.tested ?? points, gridVariant: '24-2', omittedPoints: [], angleOk: true, seed: o.seed, cfg });
	const { falsePositiveRate, fixationLossRate } = observer.params;
	const extra = createRng(o.seed ^ 0x51ed270b);
	let ms = 0, unanswered = 0, pending: number[] = [];
	for (;;) {
		const s = test.next();
		if (s.type === 'done') break;
		if (s.type === 'phase') continue;
		if (s.type === 'pause') { test.pauseStarted(ms); ms += 12000; test.resume(ms); continue; }
		if (s.type === 'rest_offer') { test.declineRest(); continue; }
		// Trials carried no size or window of their own before 1.2.0.
		const trial = { sizeDeg: cfg.protocol.stimulus_diameter_deg, windowMs: cfg.protocol.response_window_ms, ...s.trial };
		// Hunting: after three spots in a row without a press, the patient starts to guess.
		const guess = unanswered >= 3 ? (o.hunting ?? 0) : 0;
		Object.assign(observer.params, { falsePositiveRate: falsePositiveRate + guess, fixationLossRate: fixationLossRate + guess });
		let l: number | null;
		if (o.late === undefined) l = observer.respond(trial, trial.windowMs);
		else {
			const own = observer.respond(trial, Infinity), slip = extra.next() < o.late ? 1000 + 2000 * extra.next() : 0;
			const presses = own === null ? [] : [own + slip];
			// Over-eager: a press in the rhythm of the test, whatever is shown.
			if (extra.next() < (o.eager ?? 0)) presses.push(600 * extra.next());
			// A press left over from earlier spots can land on this one.
			presses.push(...pending.map((t) => t - trial.isiMs).filter((t) => t > 0));
			const first = Math.min(...presses);
			l = first < trial.windowMs ? Math.round(first) : null;
			const end = l ?? trial.windowMs;
			pending = presses.filter((t) => t !== first || l === null).map((t) => t - end);
		}
		unanswered = l === null ? unanswered + 1 : 0;
		ms += trial.isiMs + (l ?? trial.windowMs);
		test.report({ onsetMs: 0, offsetMs: 200, framesShown: 12, frameIntervalMeanMs: 16.7, frameIntervalMaxMs: 16.7, responseMs: l, responseSource: l === null ? null : 'simulated', xPx: null, yPx: null, rgbRendered: null });
	}
	if (!Number.isFinite(ms)) throw new Error('trial without timing');
	const r = test.result();
	if (r.abortReason && r.abortReason !== 'demo_failed') throw new Error(`unexpected abort: ${r.abortReason}`);
	return { tier: r.tier as string, ms, floor: r.anchorStatus === 'floor', high: r.anchorStatus === 'high', demoFailed: r.abortReason === 'demo_failed', short: !!(test as any).main?.stopped };
}
