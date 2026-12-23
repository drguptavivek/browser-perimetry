/**
 * Can the false referrals that the ten extra central points cause in tired patients be cut? `tired.ts <part> <parts>` prints
 * one JSON line per row; `tired.ts report <file>` prints the report. The changes were written down before the first run.
 */
import { readFileSync } from 'node:fs';
import { createRng, type Rng } from './.work/engine/psychophysics/rng';
import { extend, normals, points, standard62, type EyeRecord } from './fields';
import { RULES, central, configFor, drawPatient, early, focal, middle, pick, simulate, worse, type Assumptions } from './scenario';

type Config = ReturnType<typeof configFor>;
const x = (o: object) => (c: Config) => void Object.assign(c.protocol, o);
const counts = (six: number, two: number) => (c: Config) => void Object.assign(c.protocol.tier, { red_non_normal_min: six, red_absolute_min: two });
const recheck = (n: number) => (c: Config) => void (c.protocol.pass2.lucky_hit_neighbour_misses = n);
/** Quick part: every second standard point, with or without the ten extra points. A failed check also leads to the detail part. */
const stage = (extra: boolean, any: boolean) => x({ x_stage: { any, first: standard62.filter((p) => (p.id[0] === 'C' ? extra : ((Math.abs(p.x) + Math.abs(p.y)) / 6) % 2 === 1)).map((p) => p.id) } });
const CHANGES: [name: string, ...change: ((c: Config) => void)[]][] = [
	['Protocol 1.8.0, 62 points'],
	['Plain 24-2, 52 points'],
	['RED at 7 defective or 3 absolute points', counts(7, 3)],
	['Added later: the same, and RED at 2 connected absolute points', counts(7, 3), x({ x_absPair: true })],
	['Protocol 1.10.0, and fixation loss as a warning', counts(7, 3), x({ x_absPair: true, x_flWarn: true })],
	['Protocol 1.10.0, and fixation loss and three pauses as warnings', counts(7, 3), x({ x_absPair: true, x_flWarn: true, x_pauseWarn: true })],
	['Extra points left out of the point counts', x({ x_countStandard: true })],
	['Extra points left out of clusters', x({ x_clusterStandard: true })],
	['Extra points cause and get no recheck once seen', x({ x_extraApart: true })],
	['Recheck a seen point at 3 missed neighbours, not 2', recheck(3)],
	['No recheck of a seen point', recheck(99)],
	['Third look at the ten extra points', x({ x_third: 'extra' })],
	['Third look at every point inside 10 degrees', x({ x_third: 'central' })],
	['Second look with the brightest spot', x({ x_absTwice: true })],
	['Third look inside 10 degrees, extra points cause no recheck', x({ x_third: 'central', x_extraApart: true })],
	['Third look inside 10 degrees, second look with the brightest spot', x({ x_third: 'central', x_absTwice: true })],
	['Added later: recheck at 3 missed neighbours, and RED at 7 defective or 3 absolute points', recheck(3), counts(7, 3)],
	['Quick part of 36 points, all 62 after any confirmed loss', stage(true, false)],
	['Quick part of 36 points, all 62 after any single miss', stage(true, true)],
	['Quick part of 26 points, all 62 after any confirmed loss', stage(false, false)],
	['Quick part of 26 points, all 62 after any single miss', stage(false, true)],
	['Quick part of 36 points (single miss) with the two changes above', stage(true, true), recheck(3), counts(7, 3)],
	['Added later: quick part of 36 points (confirmed loss) with the same two changes', stage(true, false), recheck(3), counts(7, 3)]
];
const EYES: [string, (r: Rng, half: 0 | 1) => EyeRecord][] = [
	['Normal', (r, h) => pick(r, of(normals, h))], ['Early', (r, h) => pick(r, of(early, h))], ['Moderate or worse', (r, h) => pick(r, of(worse, h))],
	['Three connected points, 12 dB', (r, h) => focal(r, 3, 12, 'Anywhere', of(normals, h))],
	['Central defect 4 degrees wide', (r, h) => central(r, 2, of(normals, h))], ['Central defect 7 degrees wide', (r, h) => central(r, 3.5, of(normals, h))]
];
const of = (E: EyeRecord[], half: 0 | 1) => E.filter((e) => e.fold === half);
const WHO = ['cooperative', 'tired', 'difficult'] as const, HALVES = [0, 1] as const, N = 2000;
/** Tired: a cooperative patient whose missed clear spots rise from 3 to 25 % over 120 spots, as the repository's "fatigued" patient. */
const draw = (rng: Rng, who: (typeof WHO)[number]): Assumptions => (who === 'tired' ? { ...drawPatient(rng, 'cooperative'), lapse: 3, fatigue: 22 } : drawPatient(rng, who));
interface Row { who: string; name: string; half: number; eyes: { red: number; amber: number; retest: number; green: number; minutes: number; short: number }[] }

function row(who: (typeof WHO)[number], half: 0 | 1, [name, ...change]: (typeof CHANGES)[number]): Row {
	const people = createRng(5), list = Array.from({ length: 60 }, () => draw(people, who)), cfg = configFor({ ...middle(RULES), practice: 1 });
	change.forEach((f) => f(cfg));
	const tested = name.startsWith('Plain') ? points.filter((p) => p.id !== 'P26' && p.id !== 'P35') : standard62;
	return { who, name, half, eyes: EYES.map(([, eye], g) => {
		const rng = createRng(161 + g + 50 * half), o = [0, 0, 0, 0, 0, 0];
		let ms = 0, short = 0;
		for (let i = 0; i < N; i++) { const r = simulate(extend(eye(rng, half)), list[i % 60], cfg, g === 0, (161 + g + 50 * half) * 7919 + i, tested); o[r.out]++; ms += r.ms; short += +r.short; }
		return { red: o[0] / N, amber: o[1] / N, retest: (o[2] + o[3]) / N, green: (o[4] + o[5]) / N, minutes: ms / N / 60000, short: short / N };
	}) };
}
if (process.argv[2] === 'report') {
	const rows: Row[] = readFileSync(process.argv[3], 'utf8').trim().split('\n').map((l) => JSON.parse(l)), pct = (v: number) => (100 * v).toFixed(0);
	console.log(`Changes to protocol 1.8.0. ${N} simulated tests per value; the same eyes, patients and seeds in every row of a table; differences under about 3 points are noise. Values are %. "Referred" is RED or AMBER. RETEST includes a practice failed twice. "Third look": a point needs three misses, not two, before the brightest spot. "Recheck": a point seen once is shown again when enough of its neighbours were missed. "Tired": a cooperative patient whose missed clear spots rise from 3 to 25 % over the first 120 spots.\n\nThe eyes are split into two halves with no eye in common. A change is chosen on the first half and confirmed on the second. Rule set before the run: the largest fall in tired normal eyes referred, with no more than 3 points lost by cooperative patients in early loss, moderate or worse loss, or central defects 7 degrees wide. Rows marked "Added later" were added after seeing other results, so they are less certain.\n\nThe "quick part" rows show some points first and stop there if nothing is lost and the checks pass; otherwise the other points follow and all answers are kept. 36 points are every second standard point and the ten extra points; 26 points leave out the extra ones. These rows were also written down before they were run.`);
	for (const half of HALVES) for (const who of WHO) {
		console.log(`\n## ${half ? 'Second half (confirmation)' : 'First half (choice)'}: ${who} patients\n\n| Change | Normal: RED | AMBER | RETEST | GREEN | minutes | stopped after the quick part | ${EYES.slice(1).map(([n]) => `${n}: referred | GREEN | RED`).join(' | ')} | Moderate or worse: minutes |\n|${'---|'.repeat(5 + 3 * EYES.length)}`);
		for (const [name] of CHANGES) { const e = rows.find((r) => r.who === who && r.name === name && r.half === half)!.eyes; console.log(`| ${name} | ${pct(e[0].red)} | ${pct(e[0].amber)} | ${pct(e[0].retest)} | ${pct(e[0].green)} | ${e[0].minutes.toFixed(1)} | ${pct(e[0].short)} | ${e.slice(1).map((v) => `${pct(v.red + v.amber)} | ${pct(v.green)} | ${pct(v.red)}`).join(' | ')} | ${e[2].minutes.toFixed(1)} |`); }
	}
} else {
	const [part, parts] = process.argv.slice(2).map(Number);
	HALVES.flatMap((h) => WHO.flatMap((w) => CHANGES.map((c) => [w, h, c] as const))).forEach(([w, h, c], i) => { if (i % parts === part) console.log(JSON.stringify(row(w, h, c))); });
}
