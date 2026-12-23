/** What is varied (assumptions and protocol rules), which eyes are tested, and one simulated test of one eye. */
import { FIELDS } from './.work/base/psychophysics/fixtures/fields';
import { DEFAULT_CONFIG } from './.work/engine/psychophysics/config';
import type { Rng } from './.work/engine/psychophysics/rng';
import { TestRunner } from './.work/engine/psychophysics/runner';
import { clinic, extend, ids, normals, points, scored, withCentral, type EyeRecord } from './fields';
import { testEye } from './patient';

type Limits = readonly [lower: number, middle: number, upper: number, name: string, basis: string];
/** Facts about the patient, the eye and the screen that we do not know. */
export const ASSUMPTIONS = {
	shift: [-2, 4, 8, 'Conversion of Humphrey dB to our contrast (dB)', 'Two published conversions give 0 and 4.7; widened, because no screen was metered'],
	dimming: [0, 1, 6, 'Dimming of the whole field, as by cataract (dB)', 'Invented'],
	tilt: [-4, 0, 4, 'Screen error at the top edge, reversed at the bottom (dB)', 'Jeong 2008 reports more for a simulated TN panel'],
	gap: [2, 4, 6, 'Fovea above the four central points (dB)', 'Heijl 1987; Marín-Franch 2018'],
	fovealLoss: [0, 2, 8, 'Extra foveal loss in eyes with a defect (dB)', 'Invented'],
	sizeGain: [3, 6, 9, 'Gain from the large spot of the gross check (tenths of a log unit)', 'Repository default 6; limits invented'],
	spread: [5, 10, 15, 'Variability of responses (tenths of the published value)', 'Henson 2000 is 10; limits invented'],
	falsePress: [0, 4, 20, 'Presses when nothing is seen (%)', 'Practised normal subjects here: median 1, 95th percentile 8; upper limit invented'],
	eager: [0, 2, 20, 'Over-eager presses in the rhythm of the test, within 600 ms of any spot (%)', 'Invented'],
	hunting: [0, 10, 40, 'Extra guessing after three spots without a press (%)', 'Clinical owner describes the behaviour; size invented'],
	lapse: [0, 4, 15, 'Clear spots missed from the start (%)', 'Practised normal subjects here: median 0, 95th percentile 6; upper limit invented'],
	fatigue: [0, 8, 30, 'Extra clear spots missed once tired, after 120 spots (%)', 'Invented'],
	fixationLoss: [0, 10, 40, 'Presses to a spot in the blind spot (%)', 'Practised subjects here: 95th percentile 14 normal, 24 glaucoma; upper limit invented'],
	jitter: [0, 1, 4, 'Unsteady fixation (SD, half degrees)', 'Invented'],
	latency: [7, 9, 20, 'Mean response time (units of 50 ms)', 'McKendrick 2014: medians 360 to 540 ms; upper limit invented'],
	late: [0, 3, 20, 'Late presses, 1 to 3 s after the normal time, which can land on the next spot (%)', 'Invented']
} as const satisfies Record<string, Limits>;
/** Choices we make. The middle value is protocol 1.6.0. */
export const RULES = {
	margin: [4, 6, 8, 'Brightness margin above expected threshold (dB)', ''],
	misses: [2, 2, 4, 'Misses needed before the brightest spot', ''],
	gate: [0, 0, 1, 'Extra misses only for a point without a missed neighbour (1 = yes)', ''],
	practice: [0, 0, 2, 'Practice at the four central points (1 = second attempt, 2 = both)', ''],
	fpLimit: [10, 15, 35, 'False-positive limit (%)', ''],
	fnLimit: [10, 20, 40, 'False-negative limit (%)', ''],
	flLimit: [1, 2, 6, 'Fixation-loss limit (tens of %, 6 = warning only)', ''],
	blanks: [8, 15, 20, 'Blank trials (%)', ''],
	fnChecks: [4, 12, 16, 'False-negative checks (%)', ''],
	redCount: [4, 6, 10, 'Defective points for RED', ''],
	redAbsolute: [1, 2, 4, 'Absolute points for RED', ''],
	amberCount: [2, 3, 6, 'Defective points for AMBER', ''],
	amberUnreliable: [2, 2, 6, 'Defective points for AMBER in an unreliable test', ''],
	cluster: [2, 3, 5, 'Connected points that make a cluster', ''],
	central: [2, 2, 4, 'Central points in one hemifield for AMBER', ''],
	demoCorrect: [3, 4, 5, 'Practice spots, of 5, to pass the demonstration', ''],
	window: [12, 15, 20, 'Response window (tenths of a second)', ''],
	minLatency: [0, 0, 25, 'Repeat the spot after a press sooner than this (tens of ms)', ''],
	pace: [0, 0, 2, 'Pace set by the patient\'s own speed (1 = from practice, 2 = follows through the test)', ''],
	spreadOut: [0, 0, 1, 'Rechecks spread through the test (1 = yes)', '']
} as const satisfies Record<string, Limits>;
export type Assumptions = Record<keyof typeof ASSUMPTIONS, number>;
export type Rules = Record<keyof typeof RULES, number>;
export const middle = <T extends Record<string, Limits>>(t: T) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v[1]])) as Record<keyof T, number>;
/** Rates close to the median of the practised normal subjects: the limit of the method, not of the patient. */
export const ATTENTIVE: Assumptions = { ...middle(ASSUMPTIONS), falsePress: 1, eager: 0, hunting: 0, late: 0, lapse: 1, fatigue: 0, fixationLoss: 2 };

export const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
/** Whole-number draw between the limits, values near the middle likelier. */
export const near = (rng: Rng, [lo, mid, hi]: readonly [number, number, number, ...string[]]) => {
	const u = rng.next(), a = lo - 0.5, c = hi + 0.5, f = (mid - a) / (c - a);
	return Math.min(hi, Math.max(lo, Math.round(u < f ? a + Math.sqrt(u * (c - a) * (mid - a)) : c - Math.sqrt((1 - u) * (c - a) * (c - mid)))));
};
/**
 * Two kinds of patient. The eye and the screen vary in the same way for both. Every kind of behaviour lies between the
 * attentive and the middle value (cooperative), or between the middle value and the upper limit (difficult).
 */
export const BEHAVIOUR = ['falsePress', 'eager', 'hunting', 'lapse', 'fatigue', 'fixationLoss', 'jitter', 'latency', 'late'] as const;
export const PATIENTS = ['cooperative', 'difficult'] as const;
export function drawPatient(rng: Rng, kind: (typeof PATIENTS)[number]): Assumptions {
	return Object.fromEntries(keys(ASSUMPTIONS).map((k) => {
		const [, mid, hi] = ASSUMPTIONS[k];
		if (!(BEHAVIOUR as readonly string[]).includes(k)) return [k, near(rng, ASSUMPTIONS[k])];
		return [k, kind === 'cooperative' ? rng.int(ATTENTIVE[k], mid) : rng.int(mid, hi)];
	})) as Assumptions;
}

export function configFor(r: Rules) {
	const c = structuredClone(DEFAULT_CONFIG), p = c.protocol;
	p.screening.margin_log = r.margin / 10;
	Object.assign(p, { x_misses: r.misses, x_gate: r.gate === 1, x_centralDemo: r.practice, x_interleave: r.spreadOut === 1, x_flWarn: r.flLimit === 6, response_window_ms: r.window * 100, x_minLatencyMs: r.minLatency * 10, x_pace: r.pace });
	Object.assign(p.reliability, { fp_max_fraction: r.fpLimit / 100, fn_max_fraction: r.fnLimit / 100, fl_max_fraction: r.flLimit / 10 });
	Object.assign(p.reliability_trials, { fp_catch_rate: r.blanks / 100, fn_check_rate: r.fnChecks / 100 });
	Object.assign(p.tier, { red_non_normal_min: r.redCount, red_absolute_min: r.redAbsolute, amber_non_normal_min: r.amberCount, amber_unreliable_non_normal_min: r.amberUnreliable, cluster_min_size: r.cluster });
	p.central_supplement.relative_amber_min_per_hemifield = r.central;
	p.demo.min_correct = r.demoCorrect;
	return c;
}

const yOf = new Map(withCentral.map((p) => [p.id, p.y]));
export const OUTCOMES = ['RED', 'AMBER', 'Failed demonstration', 'Other RETEST', 'GREEN, raised anchor', 'GREEN'] as const;
export function simulate(e: EyeRecord, a: Assumptions, cfg: ReturnType<typeof configFor>, isNormal: boolean, seed: number, tested = points) {
	const db = Object.fromEntries(Object.keys(e.db).map((p) => [p, e.db[p] <= 0 ? 0 : e.db[p] - a.dimming - (a.tilt * yOf.get(p)!) / 21]));
	const ms = a.latency * 50, lapseRateAt = (i: number) => (a.lapse + a.fatigue * Math.min(1, i / 120)) / 100;
	const r = testEye(TestRunner, cfg, { ...e, db }, {
		persona: 'typical', shift: a.shift, gap: a.gap - (isNormal ? 0 : a.fovealLoss), seed, isNormal, spread: a.spread / 10, hunting: a.hunting / 100, eager: a.eager / 100, late: a.late / 100, haze: a.dimming, tested,
		behaviour: { falsePositiveRate: a.falsePress / 100, lapseRateAt, fixationLossRate: a.fixationLoss / 100, fixationJitterSdDeg: a.jitter / 2, latencyMeanMs: ms, latencySdMs: ms / 4, largeStimulusGainLog: a.sizeGain / 10 }
	});
	return { ms: r.ms, short: r.short, out: r.tier === 'RED' ? 0 : r.tier === 'AMBER' ? 1 : r.tier === 'RETEST' ? (r.demoFailed ? 2 : 3) : r.high ? 4 : 5 };
}

// ---- eyes ----
export const early = clinic.filter((e) => e.md <= -2 && e.md > -6), moderate = clinic.filter((e) => e.md <= -6 && e.md > -12), worse = clinic.filter((e) => e.md <= -6);
/** Eyes within 0.5 dB of a mean deviation; within 2 dB from -15 dB down. */
export const atMd = (md: number) => clinic.filter((e) => Math.abs(e.md - md) <= (md <= -15 ? 2 : 0.5));
export const pick = <T,>(rng: Rng, a: readonly T[]) => a[rng.int(0, a.length - 1)];
const lose = (e: EyeRecord, loss: (id: string) => number): EyeRecord => ({ ...e, db: Object.fromEntries(ids.map((p) => [p, Math.max(0, e.db[p] - loss(p))])) });
export type PatternName = keyof typeof FIELDS;
export const pattern = (rng: Rng, name: PatternName) => lose(pick(rng, normals), (p) => 10 * ((FIELDS[name].elevation.get(p) ?? 0) + FIELDS[name].uniform));
export const uniformLoss = (rng: Rng, depth: number) => lose(pick(rng, normals), () => depth);
const SCORED = points.filter((p) => scored.includes(p.id));
export const PLACES = {
	'Anywhere': () => true,
	'Within 10 degrees': (p: { x: number; y: number }) => Math.hypot(p.x, p.y) < 10,
	'Nasal edge': (p: { x: number }) => p.x <= -15,
	'Temporal edge': (p: { x: number }) => p.x >= 15,
	'Top two rows': (p: { y: number }) => p.y >= 15,
	'Bottom two rows': (p: { y: number }) => p.y <= -15
} as const;
/** A normal eye with `size` connected points in one hemifield, each `depth` dB worse. */
export function focal(rng: Rng, size: number, depth: number, place: keyof typeof PLACES = 'Anywhere', from = normals): EyeRecord {
	const area = SCORED.filter(PLACES[place]);
	for (;;) {
		const start = pick(rng, area), hit = [start];
		while (hit.length < size) {
			const next = area.filter((p) => !hit.includes(p) && p.y > 0 === start.y > 0 && hit.some((h) => Math.max(Math.abs(h.x - p.x), Math.abs(h.y - p.y)) <= 6));
			if (!next.length) break;
			hit.push(pick(rng, next));
		}
		if (hit.length === size) { const set = new Set(hit.map((p) => p.id)); return lose(pick(rng, from), (p) => (set.has(p) ? depth : 0)); }
	}
}
export const BUILT: PatternName[] = ['tunnel', 'central_island', 'concentric_peripheral', 'double_arcuate', 'altitudinal_superior', 'hemianopia'];
/** A round defect in the upper or lower central field of a normal eye, `radius` degrees, 20 dB deep, anywhere between the points. */
export function central(rng: Rng, radius: number, from = normals): EyeRecord {
	const r = 3 + 5 * rng.next(), t = 2 * Math.PI * rng.next(), x = r * Math.cos(t), y = r * Math.sin(t), e = extend(pick(rng, from)), upper = y > 0;
	return { ...e, db: Object.fromEntries(withCentral.map((p) => [p.id, p.y > 0 === upper && Math.hypot(p.x - x, p.y - y) <= radius ? Math.max(0, e.db[p.id] - 20) : e.db[p.id]])) };
}
