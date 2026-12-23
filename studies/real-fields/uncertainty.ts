/**
 * Uncertainty study. `uncertainty.ts run <part> <parts>` prints one JSON line per condition; `uncertainty.ts report <name>
 * <file>` prints one of the reports: assumptions, limits, trade-offs, proposals.
 *
 * "Acted on" is RED, AMBER or a demonstration in which both attempts failed. Protocol: repeat once the same day, then refer. So
 * "acted on" assumes that the repeat fails too, which overstates it, most of all in normal eyes.
 * Fixed before the first full run, and provisional until the clinical owner sets them:
 * - targets: normal eyes acted on in at most 5 %, moderate or worse loss in at least 80 %;
 * - score for a set of rules: early acted on + moderate or worse acted on - normal other RETEST, under a cap on normal acted on;
 * - the best sets are chosen on one half of the runs and reported from the other half.
 */
import { readFileSync } from 'node:fs';
import { createRng, type Rng } from './.work/engine/psychophysics/rng';
import { mean, normals, sorted, type EyeRecord } from './fields';
import { ASSUMPTIONS, ATTENTIVE, OUTCOMES, PLACES, RULES, configFor, early, focal, middle, moderate, atMd, pattern, pick, simulate, uniformLoss, worse, type Assumptions, type PatternName, type Rules } from './scenario';

const JOINT = 200, CONTEXTS = 60, RULE_SETS = 120;
type Outcome = { counts: number[]; minutes: number };
type Row = { kind: string; label: string; assumptions?: Assumptions; rules?: Rules; groups: Outcome[] };
const MID = middle(ASSUMPTIONS), NOW = middle(RULES);
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];

/** Whole-number draw between the limits, values near the middle likelier. */
const near = (rng: Rng, [lo, mid, hi]: readonly [number, number, number, ...string[]]) => {
	const u = rng.next(), a = lo - 0.5, c = hi + 0.5, f = (mid - a) / (c - a);
	return Math.min(hi, Math.max(lo, Math.round(u < f ? a + Math.sqrt(u * (c - a) * (mid - a)) : c - Math.sqrt((1 - u) * (c - a) * (c - mid)))));
};
const drawRules = (rng: Rng) => Object.fromEntries(keys(RULES).map((k) => [k, near(rng, RULES[k])])) as Rules;
/**
 * Two kinds of patient. The eye and the screen vary in the same way for both. Every kind of behaviour lies between the
 * attentive and the middle value (cooperative), or between the middle value and the upper limit (difficult).
 */
const BEHAVIOUR = ['falsePress', 'eager', 'hunting', 'lapse', 'fatigue', 'fixationLoss', 'jitter', 'latency', 'late'] as const;
const PATIENTS = ['cooperative', 'difficult'] as const;
function drawPatient(rng: Rng, kind: (typeof PATIENTS)[number]): Assumptions {
	return Object.fromEntries(keys(ASSUMPTIONS).map((k) => {
		const [, mid, hi] = ASSUMPTIONS[k];
		if (!(BEHAVIOUR as readonly string[]).includes(k)) return [k, near(rng, ASSUMPTIONS[k])];
		return [k, kind === 'cooperative' ? rng.int(ATTENTIVE[k], mid) : rng.int(mid, hi)];
	})) as Assumptions;
}
type Eye = (rng: Rng) => EyeRecord;
const BUILT: PatternName[] = ['tunnel', 'central_island', 'concentric_peripheral', 'double_arcuate', 'altitudinal_superior', 'hemianopia'];
const GROUPS: [string, Eye][] = [
	['Normal', (r) => pick(r, normals)],
	[`Early, ${early.length} clinic eyes`, (r) => pick(r, early)],
	[`Moderate, ${moderate.length} clinic eyes`, (r) => pick(r, moderate)],
	[`Moderate or worse, ${worse.length} clinic eyes`, (r) => pick(r, worse)],
	['Tunnel, island, half field, built', (r) => pattern(r, pick(r, BUILT))]
];
/** One kind of behaviour at its upper limit in an otherwise attentive patient. */
const SINGLE = BEHAVIOUR.map((k): [string, Assumptions] => [ASSUMPTIONS[k][3].replace(/ \(.*\)$/, ''), { ...ATTENTIVE, [k]: ASSUMPTIONS[k][2] }]);
/** Written down before they were run. The first group of ideas came from the council of 2026-12-23. */
const PROPOSALS: [string, Partial<Rules>][] = [
	['1.6.0', {}],
	['Second practice in the centre', { practice: 1 }],
	['Both practices in the centre', { practice: 2 }],
	['3 misses', { misses: 3 }],
	['4 misses', { misses: 4 }],
	['Isolated points 3 misses', { misses: 3, gate: 1 }],
	['Isolated points 4 misses', { misses: 4, gate: 1 }],
	['Centre + 3 misses', { practice: 2, misses: 3 }],
	['Centre + 3 misses, margin 5 dB', { practice: 2, misses: 3, margin: 5 }],
	['Centre + 4 misses, margin 5 dB', { practice: 2, misses: 4, margin: 5 }],
	['Centre + 4 misses, margin 4 dB', { practice: 2, misses: 4, margin: 4 }],
	['Centre + isolated 4 misses, margin 5 dB', { practice: 2, misses: 4, gate: 1, margin: 5 }],
	['Centre + 3 misses, fixation loss a warning', { practice: 2, misses: 3, flLimit: 6 }],
	// Added after the first run, which favoured these two changes.
	['Second in the centre + 3 misses *', { practice: 1, misses: 3 }]
];
function test(eye: Eye, n: number, isNormal: boolean, seed: number, next: () => { a: Assumptions; cfg: ReturnType<typeof configFor> }): Outcome {
	const rng = createRng(seed), counts = OUTCOMES.map(() => 0);
	let ms = 0;
	for (let i = 0; i < n; i++) { const { a, cfg } = next(), r = simulate(eye(rng), a, cfg, isNormal, seed * 7919 + i); counts[r.out]++; ms += r.ms; }
	return { counts: counts.map((c) => c / n), minutes: ms / n / 60000 };
}
const always = (a: Assumptions, r: Rules = NOW) => { const cfg = configFor(r); return () => ({ a, cfg }); };
/** Cycles through one fixed list of patients, so that every set of rules meets the same ones. */
const across = (r: Rules, seed: number, kind?: (typeof PATIENTS)[number]) => { const rng = createRng(seed), list = Array.from({ length: CONTEXTS }, (_, j) => drawPatient(rng, kind ?? PATIENTS[j % 2])), cfg = configFor(r); let i = 0; return () => ({ a: list[i++ % CONTEXTS], cfg }); };

const MDS = [-1, -2, -3, -4, -5, -6, -7, -8, -10, -12, -15, -20, -25], SIZES = [1, 2, 3, 4, 6, 9], DEPTHS = [4, 6, 8, 10, 12, 15, 20, 99];
const PATTERNS: [string, Eye][] = [
	...(['early_nasal_step', 'nasal_step', 'arcuate', 'inferior_arcuate', 'temporal_wedge', 'single_paracentral', 'paracentral_mvz', 'superior_depression_ptosis', 'double_arcuate', 'concentric_peripheral', 'tunnel', 'central_island', 'altitudinal_superior', 'quadrantanopia_superior', 'hemianopia', 'hemianopia_macular_sparing', 'central_scotoma', 'ring_scotoma', 'total_loss'] as PatternName[]).map((n): [string, Eye] => [n.replaceAll('_', ' '), (r) => pattern(r, n)]),
	...[3, 6, 9, 12, 15].map((d): [string, Eye] => [`uniform loss of ${d} dB`, (r) => uniformLoss(r, d)])
];
function* jobs(): Generator<() => Row> {
	const groups = (n: number, seed: number, next: () => ReturnType<typeof always>, only = GROUPS) => only.map(([, eye], g) => test(eye, g === 0 ? 2 * n : n, g === 0, seed + g, next()));
	yield () => ({ kind: 'mid', label: '', groups: groups(2000, 11, () => always(MID)) });
	yield () => ({ kind: 'attentive', label: '', groups: groups(2000, 11, () => always(ATTENTIVE)) });
	for (const k of keys(ASSUMPTIONS)) for (const side of [0, 2]) yield () => ({ kind: 'one', label: `${k}:${side}`, groups: groups(1000, 11, () => always({ ...MID, [k]: ASSUMPTIONS[k][side] })) });
	for (const kind of PATIENTS) for (let i = 0; i < JOINT; i++) yield () => { const a = drawPatient(createRng(9000 + i), kind); return { kind, label: String(i), assumptions: a, groups: groups(60, 20000 + 10 * i, () => always(a)) }; };
	const both = (eye: Eye, n: number, seed: number) => [ATTENTIVE, MID].map((a) => test(eye, n, false, seed, always(a)));
	for (const md of MDS) yield () => ({ kind: 'md', label: String(md), groups: both((r) => pick(r, atMd(md)), 2000, 31 - md) });
	for (const s of SIZES) for (const d of DEPTHS) yield () => ({ kind: 'focal', label: `${s}:${d}`, groups: both((r) => focal(r, s, d), 1000, 1000 + 100 * s + d) });
	for (const place of keys(PLACES)) for (const d of [8, 12, 20]) yield () => ({ kind: 'place', label: `${place}:${d}`, groups: both((r) => focal(r, 3, d, place), 1500, 3000 + d) });
	for (const [name, eye] of PATTERNS) yield () => ({ kind: 'pattern', label: name, groups: both(eye, 1500, 5000) });
	for (const k of keys(RULES)) for (const v of new Set([RULES[k][0], RULES[k][2], RULES[k][1], ...(k === 'pace' ? [1] : [])])) for (const who of PATIENTS) yield () => ({ kind: `rule ${who}`, label: `${k}:${v}`, groups: groups(1200, 41, () => across({ ...NOW, [k]: v }, 1, who)) });
	const more: typeof GROUPS = [...GROUPS, ['Three connected points, 12 dB', (r) => focal(r, 3, 12)]];
	for (const [name, change] of PROPOSALS) {
		const r = { ...NOW, ...change };
		yield () => ({ kind: 'proposal attentive', label: name, groups: groups(1500, 61, () => always(ATTENTIVE, r), more) });
		for (const who of PATIENTS) yield () => ({ kind: `proposal ${who}`, label: name, groups: groups(1500, 61, () => across(r, 5, who), more) });
		for (const [b, a] of SINGLE) yield () => ({ kind: `proposal ${b}`, label: name, groups: groups(700, 71, () => always(a, r), more) });
	}
	for (let i = 0; i < RULE_SETS; i++) for (const half of [0, 1]) yield () => { const rules = i === 0 ? NOW : drawRules(createRng(70000 + i)); return { kind: `set${half}`, label: String(i), rules, groups: groups(600, 50000 + 1000 * half, () => across(rules, 2 + half)) }; };
}

const pct = (v: number) => (100 * v).toFixed(0), line = (c: (string | number)[]) => console.log(`| ${c.join(' | ')} |`), head = (c: string[]) => { line(c); console.log(`|${'---|'.repeat(c.length)}`); };
const referred = (o: Outcome) => o.counts[0] + o.counts[1], acted = (o: Outcome) => referred(o) + o.counts[2], repeat = (o: Outcome) => o.counts[3], green = (o: Outcome) => o.counts[4] + o.counts[5];
const quantile = (a: number[], p: number) => sorted(a)[Math.round(p * (a.length - 1))];

const REPEAT = 'Both failed attempts give RETEST with one repeat the same day, and referral only if that also fails, so "acted on" assumes that the repeat fails too. This overstates it, most of all in normal eyes.';
const REPORTS: Record<string, (rows: Row[]) => void> = {
	assumptions(rows) {
		const get = (kind: string, label = '') => rows.find((r) => r.kind === kind && r.label === label)!;
		console.log(`Protocol 1.6.0 is fixed. "Acted on" is RED, AMBER or a failed demonstration (both attempts). ${REPEAT} Every value is % unless stated.\n\n## Assumptions and their limits\n`);
		head(['Assumption', 'Lower', 'Middle', 'Upper', 'Attentive patient', 'Basis']);
		for (const k of keys(ASSUMPTIONS)) { const [lo, mid, hi, name, why] = ASSUMPTIONS[k]; line([name, lo, mid, hi, ATTENTIVE[k], why]); }
		for (const [kind, title] of [['attentive', 'Attentive patient'], ['mid', 'Every assumption at its middle value']]) { console.log(`\n## ${title}\n`); head(['Eyes', ...OUTCOMES, 'Acted on', 'Minutes']); get(kind).groups.forEach((g, i) => line([GROUPS[i][0], ...g.counts.map(pct), pct(acted(g)), g.minutes.toFixed(1)])); }
		for (const [kind, title] of [['cooperative', 'cooperative patients'], ['difficult', 'difficult patients, every difficulty at once']]) {
			const R = rows.filter((r) => r.kind === kind), range = (f: (o: Outcome) => number, g: number, show = pct) => { const v = R.map((r) => f(r.groups[g])); return `${show(quantile(v, 0.5))} (${show(quantile(v, 0.05))} to ${show(quantile(v, 0.95))})`; };
			console.log(`\n## All assumptions varied together: ${title}\n\n${R.length} random combinations. ${kind === 'cooperative' ? 'Behaviour lies between the attentive and the middle values' : 'Every kind of behaviour lies between its middle value and its upper limit'}. Median (5th to 95th percentile). This is the spread over our assumptions, not a confidence interval.\n`);
			head(['Eyes', 'RED or AMBER', 'Acted on', 'Other RETEST', 'GREEN', 'Minutes']);
			GROUPS.forEach(([name], g) => line([name, range(referred, g), range(acted, g), range(repeat, g), range(green, g), range((o) => o.minutes, g, (v) => v.toFixed(1))]));
			const meets = (f: (r: Row) => boolean) => pct(mean(R.map((r) => +f(r))));
			console.log(`\nCombinations that meet the provisional targets: normal eyes acted on in at most 5 %: ${meets((r) => acted(r.groups[0]) <= 0.05)} %; moderate or worse acted on in at least 80 %: ${meets((r) => acted(r.groups[3]) >= 0.8)} %; both: ${meets((r) => acted(r.groups[0]) <= 0.05 && acted(r.groups[3]) >= 0.8)} %.`);
		}
		console.log('\n## Which assumption matters\n\nOne assumption moved to its lower, then its upper limit; the others stay at their middle value.\n');
		head(['Assumption', 'Normal acted on', 'Normal RETEST', 'Early acted on', 'Early GREEN', 'Moderate or worse acted on', 'Moderate or worse RETEST', 'Minutes, normal']);
		for (const k of keys(ASSUMPTIONS)) { const a = get('one', `${k}:0`).groups, b = get('one', `${k}:2`).groups, c = (f: (o: Outcome) => number, g: number) => `${pct(f(a[g]))} to ${pct(f(b[g]))}`; line([ASSUMPTIONS[k][3], c(acted, 0), c(repeat, 0), c(acted, 1), c(green, 1), c(acted, 3), c(repeat, 3), `${a[0].minutes.toFixed(1)} to ${b[0].minutes.toFixed(1)}`]); }
	},
	limits(rows) {
		const cell = (kind: string, label: string, i: number) => rows.find((r) => r.kind === kind && r.label === label)!.groups[i];
		console.log(`Protocol 1.6.0. What size and depth of loss can the test find? An attentive patient shows the limit of the method. The "middle" patient has every assumption at its middle value. Read each value against the false alarms in normal eyes, first line below. "Acted on" is RED, AMBER or a failed demonstration (both attempts); the rest is GREEN or another RETEST. ${REPEAT} All built defects are placed in measured fields.\n`);
		const base = (k: string) => rows.find((r) => r.kind === k)!.groups[0];
		console.log(`Normal eyes acted on: attentive ${pct(acted(base('attentive')))} %, middle ${pct(acted(base('mid')))} %. Normal eyes GREEN: attentive ${pct(green(base('attentive')))} %, middle ${pct(green(base('mid')))} %.\n`);
		const pair = (kind: string, label: string) => [0, 1].flatMap((i) => { const o = cell(kind, label, i); return [pct(acted(o)), pct(repeat(o)), pct(green(o))]; }), cols = ['Attentive: acted on', 'RETEST', 'GREEN', 'Middle: acted on', 'RETEST', 'GREEN'];
		console.log('## By mean deviation\n\nMeasured clinic eyes within 0.5 dB of each value (within 2 dB from -15 dB down).\n'); head(['Mean deviation (dB)', 'Eyes', ...cols]); for (const m of MDS) line([m, atMd(m).length, ...pair('md', String(m))]);
		for (const [i, who] of ['attentive', 'middle'].entries()) { console.log(`\n## One connected defect, ${who} patient: acted on (GREEN), %\n`); head(['Points', ...DEPTHS.map((d) => (d === 99 ? 'Total loss' : `${d} dB`))]); for (const s of SIZES) line([s, ...DEPTHS.map((d) => { const o = cell('focal', `${s}:${d}`, i); return `${pct(acted(o))} (${pct(green(o))})`; })]); }
		console.log('\n## Three connected points, by place: acted on (GREEN), %\n'); head(['Place', ...['Attentive', 'Middle'].flatMap((w) => [8, 12, 20].map((d) => `${w}, ${d} dB`))]); for (const p of keys(PLACES)) line([p, ...[0, 1].flatMap((i) => [8, 12, 20].map((d) => { const o = cell('place', `${p}:${d}`, i); return `${pct(acted(o))} (${pct(green(o))})`; }))]);
		console.log('\n## By pattern\n\nBuilt patterns from the repository. "Raised anchor" is GREEN with the note that central sensitivity is reduced.\n'); head(['Pattern', ...cols, 'Attentive: raised anchor', 'Middle: raised anchor']); for (const [n] of PATTERNS) line([n, ...pair('pattern', n), pct(cell('pattern', n, 0).counts[4]), pct(cell('pattern', n, 1).counts[4])]);
	},
	'trade-offs'(rows) {
		console.log(`"Acted on" is RED, AMBER or a failed demonstration (both attempts). ${REPEAT} Values are %. Every setting meets the same simulated patients. Cooperative: behaviour between the attentive and the middle values. Difficult: every kind of behaviour between its middle value and its upper limit. Differences under about 2 points are noise.`);
		const cols = ['Normal acted on', 'Normal RETEST', 'Normal GREEN', 'Early acted on', 'Early GREEN', 'Moderate or worse acted on', 'Moderate or worse RETEST', 'Tunnel or half field acted on', 'Minutes, normal'];
		const show = (g: Outcome[]) => [acted(g[0]), repeat(g[0]), green(g[0]), acted(g[1]), green(g[1]), acted(g[3]), repeat(g[3]), acted(g[4])].map(pct).concat(g[0].minutes.toFixed(1));
		for (const who of PATIENTS) {
			const at = (l: string) => show(rows.find((r) => r.kind === `rule ${who}` && r.label === l)!.groups);
			console.log(`\n## One rule at a time, ${who} patients\n`);
			head(['Rule', 'Setting', ...cols]);
			line(['**Protocol 1.6.0**', '', ...at(`margin:${NOW.margin}`)]);
			for (const k of keys(RULES)) for (const v of [RULES[k][0], ...(k === 'pace' ? [1] : []), RULES[k][2]]) if (v !== NOW[k]) line([RULES[k][3], `${NOW[k]} to ${v}`, ...at(`${k}:${v}`)]);
		}
		const A = rows.filter((r) => r.kind === 'set0'), B = new Map(rows.filter((r) => r.kind === 'set1').map((r) => [r.label, r])), score = (r: Row) => acted(r.groups[1]) + acted(r.groups[3]) - repeat(r.groups[0]);
		console.log(`\n## Whole sets of rules\n\n${RULE_SETS} random sets, tested on cooperative and difficult patients in equal numbers. For each cap on normal eyes acted on, the three best sets by early acted on + moderate or worse acted on - normal RETEST. Chosen on one group of simulated patients; the values shown come from a second group (the eyes are the same).\n`);
		head(['Cap', 'Set', ...cols]); line(['', '**1.6.0**', ...show(B.get('0')!.groups)]);
		const used = new Set<string>();
		for (const cap of [0.05, 0.1, 0.15, 0.2]) for (const r of A.filter((r) => acted(r.groups[0]) <= cap).sort((a, b) => score(b) - score(a)).slice(0, 3)) { used.add(r.label); line([`${pct(cap)} %`, r.label, ...show(B.get(r.label)!.groups)]); }
		console.log('\n### Rules in those sets\n'); const u = [...used]; head(['Rule', '1.6.0', ...u]); for (const k of keys(RULES)) line([RULES[k][3], NOW[k], ...u.map((l) => { const v = B.get(l)!.rules![k]; return v === NOW[k] ? '' : v; })]);
		console.log('\n(Empty: as in 1.6.0.) These sets show what is possible. They are not candidates for use: they were chosen on the same few eyes, and the mixture of patients is assumed.');
	},
	proposals(rows) {
		const at = (who: string, name: string) => rows.find((r) => r.kind === `proposal ${who}` && r.label === name)!.groups;
		console.log(`Changes proposed by the council of 2026-12-23 and their combinations, listed before they were run, except the one marked *, which joins the two best. The changes were first chosen on 18 other eyes, so for them the clinic eyes are a new test. Every proposal meets the same simulated patients. Values are %. "Referred" is RED or AMBER after a completed test. "Failed" is a demonstration in which both attempts failed, so there is no field. "Acted on" is both. ${REPEAT} Differences under about 3 points are noise.`);
		for (const [who, title] of [['attentive', 'Attentive patient'], ['cooperative', 'Cooperative patients'], ['difficult', 'Difficult patients, every difficulty at once']]) {
			console.log(`\n## ${title}\n`);
			head(['Proposal', 'Normal: referred', 'failed', 'RETEST', 'GREEN', 'Early: referred', 'failed', 'GREEN', 'Three points 12 dB: acted on', 'Moderate: referred', 'failed', 'Moderate or worse: referred', 'failed', 'RETEST', 'GREEN', 'Tunnel or half field: referred', 'failed', 'Minutes, normal']);
			for (const [name] of PROPOSALS) { const [n, e, m, w, t, f] = at(who, name), failed = (o: Outcome) => o.counts[2]; line([name, ...[referred(n), failed(n), repeat(n), green(n), referred(e), failed(e), green(e), acted(f), referred(m), failed(m), referred(w), failed(w), repeat(w), green(w), referred(t), failed(t)].map(pct), n.minutes.toFixed(1)]); }
		}
		for (const [title, g, f] of [['Normal eyes acted on', 0, acted], ['Normal eyes with a RETEST', 0, repeat], ['Early loss acted on', 1, acted], ['Moderate or worse: referred after a completed test', 3, referred]] as [string, number, (o: Outcome) => number][]) {
			console.log(`\n## One difficulty at a time: ${title}\n\nAn attentive patient with one behaviour at its upper limit.\n`);
			const some = PROPOSALS.map((p) => p[0]).filter((n) => ['1.6.0', 'Second practice in the centre', '3 misses', '4 misses', 'Second in the centre + 3 misses *', 'Centre + 3 misses, fixation loss a warning'].includes(n));
			head(['Behaviour', ...some]);
			for (const [b] of [['attentive'], ...SINGLE] as [string][]) line([b === 'attentive' ? 'None' : b, ...some.map((n) => pct(f(at(b, n)[g])))]);
		}
	}
};
if (process.argv[2] === 'run') { const [part, parts] = process.argv.slice(3).map(Number); let i = 0; for (const job of jobs()) if (i++ % parts === part) console.log(JSON.stringify(job())); }
else REPORTS[process.argv[3]](readFileSync(process.argv[4], 'utf8').trim().split('\n').map((l) => JSON.parse(l)));
