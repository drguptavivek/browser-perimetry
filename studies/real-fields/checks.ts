/** Proves that the patched engine with every experiment off equals the unpatched engine, and measures a simulator flaw. */
import { simulateTest as baseSim } from './.work/base/psychophysics/simulation/harness';
import { simulateTest as patchedSim } from './.work/engine/psychophysics/simulation/harness';
import { FIELDS } from './.work/base/psychophysics/fixtures/fields';
const personas = ['ideal', 'typical', 'fatigued', 'slow'] as const, err: Record<string, number[]> = {}, tiers: Record<string, Record<string, number>> = {};
let n = 0;
for (const f of ['normal', 'nasal_step', 'arcuate'] as const) for (const p of personas) for (let seed = 1; seed <= 400; seed++) {
	const a = baseSim({ field: FIELDS[f], persona: p, seed }), b = patchedSim({ field: FIELDS[f], persona: p, seed });
	if (JSON.stringify(a.runner.presentations) !== JSON.stringify(b.runner.presentations) || JSON.stringify(a.result) !== JSON.stringify(b.result)) throw new Error(`patched engine differs: ${f} ${p} seed ${seed}`);
	n++;
	if (f === 'normal') { (err[p] ??= []).push(10 * Math.log10(a.result.cF / 0.15)); (tiers[p] ??= { RED: 0, AMBER: 0, GREEN: 0, RETEST: 0 })[a.result.tier]++; }
}
console.log(`Patched engine with all experiments off is identical to the unpatched engine in ${n} of ${n} runs (every presentation and result).\n`);
console.log('Repository harness, synthetic normal field, age 45, 400 runs per persona:\n\n| Persona | RED | AMBER | GREEN | RETEST | Mean anchor error (dB) |\n|---|---|---|---|---|---|');
for (const p of personas) console.log(`| ${p} | ${tiers[p].RED} | ${tiers[p].AMBER} | ${tiers[p].GREEN} | ${tiers[p].RETEST} | ${(err[p].reduce((x, y) => x + y, 0) / err[p].length).toFixed(2)} |`);
