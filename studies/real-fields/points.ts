/**
 * Does the test need all 54 points? Protocol 1.7.0 on the same eyes with other sets of points. `points.ts <part> <parts>`
 * prints one JSON line per row; `points.ts report <file>` prints the report. The sets were written down before the first run.
 */
import { readFileSync } from 'node:fs';
import { createRng, type Rng } from './.work/engine/psychophysics/rng';
import { extend, normals, points, withCentral, type EyeRecord } from './fields';
import { ATTENTIVE, BUILT, RULES, configFor, drawPatient, early, focal, middle, pattern, pick, simulate, worse, type Assumptions, type Rules } from './scenario';

const NOW: Rules = { ...middle(RULES), practice: 1 };
const FEWER: Partial<Rules> = { redCount: 3, amberCount: 2, cluster: 2 };
const all = () => true, half = (p: { x: number; y: number }) => ((Math.abs(p.x) + Math.abs(p.y)) / 6) % 2 === 1;
type Point = (typeof points)[number];
/** A round defect in the upper or lower central field of a normal eye, `radius` degrees, 20 dB deep, anywhere between the points. */
function central(rng: Rng, radius: number): EyeRecord {
	const r = 3 + 5 * rng.next(), t = 2 * Math.PI * rng.next(), x = r * Math.cos(t), y = r * Math.sin(t), e = extend(pick(rng, normals)), upper = y > 0;
	return { ...e, db: Object.fromEntries(withCentral.map((p) => [p.id, p.y > 0 === upper && Math.hypot(p.x - x, p.y - y) <= radius ? Math.max(0, e.db[p.id] - 20) : e.db[p.id]])) };
}
/** `then`: when the first set does not end GREEN, test all points and use that result. */
const SETS: [name: string, keep: (p: Point) => boolean, rules: Partial<Rules>, extra?: 'then' | 'central'][] = [
	['All points, 1.7.0', all, {}],
	['Without the two beside the blind spot', (p) => p.id !== 'P26' && p.id !== 'P35', {}],
	['Without the outer edge', (p) => Math.hypot(p.x, p.y) < 21.5, {}],
	['52 and ten extra central points', (p) => p.id !== 'P26' && p.id !== 'P35', {}, 'central'],
	['The same, central rule at 3 points', (p) => p.id !== 'P26' && p.id !== 'P35', { central: 3 }, 'central'],
	['Every second point, same rules', half, {}],
	['Every second point, rules for fewer points', half, FEWER],
	['Every second point, then all unless GREEN', half, FEWER, 'then'],
	['All points, practice passed at 3 of 5', all, { demoCorrect: 3 }]
];
const EYES: [string, (r: Rng) => EyeRecord][] = [
	['Normal', (r) => pick(r, normals)], ['Early', (r) => pick(r, early)], ['Moderate or worse', (r) => pick(r, worse)],
	['Tunnel, island, half field', (r) => pattern(r, pick(r, BUILT))], ['Three connected points, 12 dB', (r) => focal(r, 3, 12)],
	['Central defect 4 degrees wide', (r) => central(r, 2)], ['Central defect 7 degrees wide', (r) => central(r, 3.5)]
];
const WHO = ['attentive', 'cooperative', 'difficult'] as const, N = 2000;
interface Row { who: string; set: string; count: number; eyes: { referred: number; failed: number; retest: number; green: number; minutes: number }[] }

function row(who: (typeof WHO)[number], [set, keep, rules, extra]: (typeof SETS)[number]): Row {
	const people = createRng(5), list: Assumptions[] = Array.from({ length: 60 }, () => (who === 'attentive' ? ATTENTIVE : drawPatient(people, who)));
	const tested = (extra === 'central' ? withCentral : points).filter(keep), cfg = configFor({ ...NOW, ...rules }), full = configFor(NOW);
	return { who, set, count: tested.length, eyes: EYES.map(([, eye], g) => {
		const rng = createRng(61 + g), o = [0, 0, 0, 0, 0, 0];
		let ms = 0;
		for (let i = 0; i < N; i++) {
			const e = extend(eye(rng)), a = list[i % 60], seed = (61 + g) * 7919 + i;
			let r = simulate(e, a, cfg, g === 0, seed, tested);
			// Time of one full test: the answers of the first stage would be kept.
			if (extra === 'then' && r.out < 4) r = simulate(e, a, full, g === 0, seed);
			o[r.out]++; ms += r.ms;
		}
		return { referred: (o[0] + o[1]) / N, failed: o[2] / N, retest: o[3] / N, green: (o[4] + o[5]) / N, minutes: ms / N / 60000 };
	}) };
}
if (process.argv[2] === 'report') {
	const rows: Row[] = readFileSync(process.argv[3], 'utf8').trim().split('\n').map((l) => JSON.parse(l)), pct = (v: number) => (100 * v).toFixed(0);
	console.log(`Protocol 1.7.0 with other sets of points. ${N} simulated tests per value, the same eyes and patients in every row; differences under about 3 points are noise. Values are %. "Referred" is RED or AMBER after a completed test; "failed" is a practice failed twice. "Rules for fewer points": RED at 3 defective points instead of 6, AMBER at 2 instead of 3, a cluster of 2 instead of 3. The two-stage row runs a new simulated test when the first stage is not GREEN and counts the time of that test only. A failed check or an odd first stage therefore gets a fresh start, which makes its RETEST and false referral look lower than they would be.\n\nLimits: the real fields have 54 points, so points elsewhere cannot be tested with them. Values at the ten extra central points are filled in from the neighbouring points. "Central defect" is a round defect 20 dB deep in the upper or lower half of a normal eye, centred at random 3 to 8 degrees from fixation. The extra points were added to this study after the first run, following published work.`);
	for (const who of WHO) {
		console.log(`\n## ${who[0].toUpperCase() + who.slice(1)} patients\n\n| Points tested | Number | ${EYES.map(([n]) => `${n}: referred | failed | RETEST | GREEN | minutes`).join(' | ')} |\n|${'---|'.repeat(2 + 5 * EYES.length)}`);
		for (const [name] of SETS) { const r = rows.find((r) => r.who === who && r.set === name)!; console.log(`| ${name} | ${r.count} | ${r.eyes.map((e) => `${pct(e.referred)} | ${pct(e.failed)} | ${pct(e.retest)} | ${pct(e.green)} | ${e.minutes.toFixed(1)}`).join(' | ')} |`); }
	}
} else {
	const [part, parts] = process.argv.slice(2).map(Number);
	WHO.flatMap((w) => SETS.map((s) => [w, s] as const)).forEach(([w, s], i) => { if (i % parts === part) console.log(JSON.stringify(row(w, s))); });
}
