/** Runs one past protocol version on the same real fields and simulated patients as every other version. Usage: history.ts <id> <repeats>. */
import { execFileSync } from 'node:child_process';
import { WORK, extend, glaucoma, mean, normals, standard62, type EyeRecord } from './fields';
import { SHIFT, testEye, type Mapping, type Persona } from './patient';
import { VERSIONS } from './versions';

const v = VERSIONS.find((x) => x.id === process.argv[2])!, REPEATS = +process.argv[3], pct = (n: number) => (100 * n).toFixed(1);
const dir = `${WORK}/versions/${v.id}/psychophysics`, { TestRunner } = await import(`${dir}/runner.ts`), { DEFAULT_CONFIG } = await import(`${dir}/config.ts`);
if (DEFAULT_CONFIG.protocol.version !== v.protocol || DEFAULT_CONFIG.hillOfVision.version !== v.hill) throw new Error(`${v.commit} carries protocol ${DEFAULT_CONFIG.protocol.version}, hill ${DEFAULT_CONFIG.hillOfVision.version}`);

console.log(`- Commit: \`${v.commit}\`, ${v.date}; hill of vision table ${v.hill}\n- Change: ${v.change}\n- Reason: ${v.why}\n`);
const extra = DEFAULT_CONFIG.protocol.default_pattern === '24-2-custom-central';
console.log(`## Real fields\n\n${normals.length} normal and ${glaucoma.length} glaucoma eyes. All values are % of runs except minutes.${extra ? ' 62 points; values at the ten extra central points are filled in from their neighbours.' : ''}\n`);
const cols = ['Simulated patient', 'Contrast mapping', 'Normal: RED', 'Normal: AMBER', 'Normal: GREEN', 'Normal: RETEST', 'Minutes', 'Glaucoma: referred', 'Glaucoma: GREEN', 'Glaucoma: RETEST', 'MD -2 or worse: referred', 'MD -2 or worse: GREEN', 'MD -2 or worse: RETEST'];
console.log(`| ${cols.join(' | ')} |\n|${'---|'.repeat(cols.length)}`);
const withLoss = glaucoma.map((e, j) => (e.md <= -2 ? j : -1)).filter((j) => j >= 0);
for (const [persona, mapping] of [['typical', 'direct'], ['typical', 'aligned'], ['fatigued', 'direct']] as [Persona, Mapping][]) {
	const go = (E: EyeRecord[], n: number, isNormal: boolean) => E.map((e, j) => Array.from({ length: n }, (_, i) => testEye(TestRunner, structuredClone(DEFAULT_CONFIG), extra ? extend(e) : e, { persona, shift: SHIFT[mapping], gap: 4, seed: 1000 + j * 1000 + i, isNormal, tested: extra ? standard62 : undefined })));
	const N = go(normals, REPEATS, true), G = go(glaucoma, REPEATS * 3, false), L = withLoss.map((j) => G[j]);
	const share = (g: { tier: string }[][], ...t: string[]) => pct(mean(g.map((r) => mean(r.map((x) => +t.includes(x.tier))))));
	console.log(`| ${[persona, mapping, ...['RED', 'AMBER', 'GREEN', 'RETEST'].map((t) => share(N, t)), (mean(N.flat().map((r) => r.ms)) / 60000).toFixed(1), ...[G, L].flatMap((g) => [share(g, 'RED', 'AMBER'), share(g, 'GREEN'), share(g, 'RETEST')])].join(' | ')} |`);
}

console.log('\n## Report written at the time\n');
let report = '';
if (!v.take) try { report = execFileSync('git', ['show', `${v.commit}:docs/simulation-report.md`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* no report existed yet */ }
const table = report.match(/## Tier distribution[^\n]*\n([\s\S]*?)\n## /)?.[1].trim();
console.log(table ? `RED / AMBER / GREEN / RETEST in %, copied from \`docs/simulation-report.md\` at this commit. The fields are invented and include the extra central points, so do not compare these values with the table above.\n\n${table}` : 'None. The first simulation report was committed with 1.4.0; effects noted at the time are in the decision log (`docs/protocol.md` section 8).');
