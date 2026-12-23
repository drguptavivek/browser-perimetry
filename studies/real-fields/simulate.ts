/**
 * Runs the real fields through the test, once per protocol variant. Usage: simulate.ts <persona> <mapping> <foveal gap dB> <repeats>.
 * Acceptance rule, fixed before the first run: accept a change only if false referral (RED or AMBER in normal eyes) rises by at
 * most 1 percentage point AND missed loss (GREEN in glaucoma eyes) or RETEST falls by at least 3 points.
 */
import { DEFAULT_CONFIG } from './.work/engine/psychophysics/config';
import { createRng } from './.work/engine/psychophysics/rng';
import { TestRunner } from './.work/engine/psychophysics/runner';
import { glaucoma, mean, normals, regionalOffsets, sorted, type EyeRecord } from './fields';
import { SHIFT, testEye, type Mapping, type Persona } from './patient';

const persona = process.argv[2] as Persona, mapping = process.argv[3] as Mapping, gap = +process.argv[4], REPEATS = +process.argv[5];

const FOVEA = { mode: 'fovea', lo: 2, k4: 1 }, FOUR = { mode: 'four', lo: 0, k4: 1 };
const warn = { x_flWarn: true }, spread = { x_interleave: true }, alarm = { x_bsConfirm: true, ...warn, ...spread };
const VARIANTS: [name: string, options: Record<string, unknown>, regional?: boolean][] = [
	['current', {}],
	['new staircase, same floor (control)', { x_anchor: FOVEA }],
	['fainter anchor floor', { x_anchor: { ...FOVEA, lo: 0 } }],
	['four points when the fovea hits the floor', { x_anchor: { ...FOVEA, mode: 'fallback' } }],
	['four-point anchor', { x_anchor: FOUR }],
	['blind spot confirmed', { x_bsConfirm: true }],
	['fixation loss as warning', warn],
	['rechecks spread out', spread],
	['regional normal values', {}, true],
	['confirmed + warning + spread', alarm],
	['four-point + regional + confirmed + warning + spread', { x_anchor: FOUR, ...alarm }, true],
	['four-point + confirmed + warning + spread', { x_anchor: FOUR, ...alarm }],
	['warning + spread (post hoc)', { ...warn, ...spread }],
	['warning + spread + regional (post hoc)', { ...warn, ...spread }, true]
];
// Normal eyes never use offsets derived from themselves: each half is tested with the other half's values.
const OFFSETS = [regionalOffsets(normals.filter((e) => e.fold === 1)), regionalOffsets(normals.filter((e) => e.fold === 0)), regionalOffsets(normals)];

function run(e: EyeRecord, options: Record<string, unknown>, regional: boolean, seed: number, isNormal: boolean) {
	const cfg = structuredClone(DEFAULT_CONFIG);
	Object.assign(cfg.protocol, options, regional ? { x_offsets: OFFSETS[isNormal ? e.fold : 2] } : {});
	return testEye(TestRunner, cfg, e, { persona, shift: SHIFT[mapping], gap, seed, isNormal });
}
type Run = ReturnType<typeof run>;

const pct = (v: number) => (100 * v).toFixed(1), rate = (g: Run[][], f: (r: Run) => boolean) => g.map((r) => mean(r.map((x) => +f(x))));
const referred = (r: Run) => r.tier === 'RED' || r.tier === 'AMBER', is = (t: string) => (r: Run) => r.tier === t;
/** Difference from `current` with a 95 % interval from resampling eyes. */
function change(a: number[], b: number[]): string {
	const d = a.map((v, i) => v - b[i]), rng = createRng(5), m = sorted(Array.from({ length: 1000 }, () => mean(d.map(() => d[rng.int(0, d.length - 1)]))));
	return `${pct(mean(d))} (${pct(m[25])} to ${pct(m[974])})`;
}
const withLoss = glaucoma.filter((e) => e.md <= -2);
console.log(`## Persona ${persona}, ${mapping} mapping, fovea ${gap} dB above the central points\n`);
const cols = ['Variant', 'Normal: RED', 'Normal: referred', 'Normal: RETEST', 'Minutes', 'Anchor at floor', 'Glaucoma: referred', 'Glaucoma: GREEN', 'Glaucoma: RETEST', 'MD -2 or worse: referred', 'MD -2 or worse: GREEN', 'Change, normal referred', 'Change, glaucoma GREEN', 'Change, normal RETEST'];
console.log(`| ${cols.join(' | ')} |\n|${cols.map(() => '---').join('|')}|`);
let base: number[][] | null = null, demo = '';
for (const [name, options, regional = false] of VARIANTS) {
	const [N, G, L] = [normals, glaucoma, withLoss].map((E, k) => E.map((e, j) => Array.from({ length: k ? REPEATS * 3 : REPEATS }, (_, i) => run(e, options, regional, 1000 + j * 1000 + i, k === 0))));
	const key = [rate(N, referred), rate(G, is('GREEN')), rate(N, is('RETEST'))];
	if (!base) { base = key; demo = [-2, -6].map((md) => { const g = L.filter((_, j) => withLoss[j].md <= md); return `${pct(mean(rate(g, (r) => r.demoFailed)))} % at MD ${md} dB or worse (${g.length} eyes)`; }).join(', '); }
	const all = N.flat();
	console.log(`| ${[name, pct(mean(rate(N, is('RED')))), pct(mean(key[0])), pct(mean(key[2])), (mean(all.map((r) => r.ms)) / 60000).toFixed(1), pct(mean(all.map((r) => +r.floor))), pct(mean(rate(G, referred))), pct(mean(key[1])), pct(mean(rate(G, is('RETEST')))), pct(mean(rate(L, referred))), pct(mean(rate(L, is('GREEN')))), ...(key === base ? ['', '', ''] : key.map((k, i) => change(k, base![i])))].join(' | ')} |`);
}
console.log(`\nDemonstration failed twice under the current protocol: ${demo}.\n`);
