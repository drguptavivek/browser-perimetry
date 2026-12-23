/** Describes the upstream data against the protocol's assumptions. Prints Markdown. */
import { existsSync } from 'node:fs';
import { WORK, clinic, dbPerYear, glaucoma, hillResiduals, load, mean, median, normals, points, scored, sd, sorted } from './fields';

const f1 = (v: number) => v.toFixed(1), row = (...c: unknown[]) => console.log(`| ${c.join(' | ')} |`);
const head = (...c: string[]) => { row(...c); row(...c.map(() => '---')); };
const q = (a: number[], p: number) => { const s = sorted(a), h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (h - i) * ((s[i + 1] ?? s[i]) - s[i]); };

console.log('## Eyes used\n');
console.log(`${normals.length} normal eyes, ${load('normals').id.length} tests, median age ${median(normals.map((e) => e.age))}, ${f1(dbPerYear * 10)} dB per decade. ${glaucoma.length} glaucoma eyes, ${load('glaucoma').id.length} tests, median age ${median(glaucoma.map((e) => e.age))}.\n`);
console.log(`Glaucoma mean deviation (dB): ${sorted(glaucoma.map((e) => e.md)).map(f1).join(', ')}.`);
console.log(`${glaucoma.filter((e) => e.md <= -2).length} eyes are at -2 dB or worse, ${glaucoma.filter((e) => e.md <= -6).length} at -6 dB or worse.\n`);
const band = (lo: number, hi: number) => clinic.filter((e) => e.md > lo && e.md <= hi).length;
console.log(`${clinic.length} clinic eyes (University of Washington, routine care, any diagnosis), one per patient, three tests within three years, median age ${f1(median(clinic.map((e) => e.age)))}. Mean deviation better than -2 dB: ${band(-2, 99)}; -2 to -6: ${band(-6, -2)}; -6 to -12: ${band(-12, -6)}; -12 or worse: ${band(-99, -12)}.\n`);
for (const k of ['normals', 'glaucoma']) { const D = load(k), n = D.id.length, s = (c: string, t: number) => ((100 * D[c].filter((v: number) => v > t).length) / n).toFixed(1); console.log(`- ${k}: tests with fixation losses > 20 %: ${s('fl', 0.2)} %; false positives > 15 %: ${s('fpr', 0.15)} %; false negatives > 20 %: ${s('fnr', 0.2)} %`); }

console.log('\n## Test-retest variability by sensitivity (glaucoma eyes, 12 tests each)\n');
{ const D = load('glaucoma'), bins = new Map<number, number[]>();
	for (const id of new Set(D.id)) { const ix = D.id.flatMap((v: unknown, i: number) => (v === id ? [i] : []));
		for (let l = 1; l <= 54; l++) { const v = ix.map((i: number) => Math.max(D[`l${l}`][i], 0)), b = Math.min(Math.floor(mean(v) / 5) * 5, 30); bins.set(b, [...(bins.get(b) ?? []), sd(v)]); } }
	head('Mean sensitivity (dB)', 'Points', 'Median SD (dB)', '90th percentile SD (dB)');
	for (const b of sorted([...bins.keys()])) row(`${b}-${b + 5}`, bins.get(b)!.length, f1(median(bins.get(b)!)), f1(q(bins.get(b)!, 0.9))); }

console.log('\n## Normal eyes against the protocol hill of vision\n\nMedian of measured minus modelled sensitivity (dB), relative to the four central points. Right-eye layout; positive means the eye is better than the protocol assumes.\n');
{ const r = hillResiduals(normals), xs = [-27, -21, -15, -9, -3, 3, 9, 15, 21]; head('y \\ x', ...xs.map(String));
	for (const y of [21, 15, 9, 3, -3, -9, -15, -21]) row(y, ...xs.map((x) => { const p = points.find((p) => p.x === x && p.y === y); return p && scored.includes(p.id) ? f1(median(r[p.id])) : ''; })); }

console.log('\n## Response time by distance from threshold (OPI, 12 people)\n\nNegative distance means brighter than threshold.\n');
{ const { Rt, Dist } = load('responseTimes') as Record<string, number[]>, cut = [-Infinity, -6, -3, -1, 1, 3, 6, 10];
	head('Distance (dB)', 'n', '1st pct (ms)', 'Median', '95th', '99th', 'Under 180 ms (%)', 'Over 1000 ms (%)');
	for (let i = 0; i < cut.length - 1; i++) { const v = Rt.filter((_, j) => Dist[j] > cut[i] && Dist[j] <= cut[i + 1]); const pc = (f: (t: number) => boolean) => f1((100 * v.filter(f).length) / v.length); row(`${cut[i]} to ${cut[i + 1]}`, v.length, Math.round(q(v, 0.01)), Math.round(q(v, 0.5)), Math.round(q(v, 0.95)), Math.round(q(v, 0.99)), pc((t) => t < 180), pc((t) => t > 1000)); } }

if (existsSync(`${WORK}/data/iowa.json`)) {
	console.log('\n## How well one central spot predicts the field (Marin-Franch 2018, size V, two tests per eye)\n');
	const W = load('iowa'), loc = W['central locmap'].map((r: any) => ({ k: r.location, e: Math.hypot(+r.x, +r.y) })), by = new Map<string, any[]>();
	for (const r of W['Central Grid']) by.set(r.id, [...(by.get(r.id) ?? []), r]);
	const near = loc.filter((l: any) => l.e < 7).map((l: any) => l.k), mid = loc.filter((l: any) => l.e > 10 && l.e < 27).map((l: any) => l.k);
	const E = [...by.values()].map((v) => ({ F: v.map((r) => +r.fovea), N: v.map((r) => mean(near.map((k: string) => +r[k]))), M: v.map((r) => mean(mid.map((k: string) => +r[k]))) }));
	const d = (a: 'F' | 'N', b: 'N' | 'M') => { const x = E.map((e) => mean(e[a]) - mean(e[b])); return [f1(mean(x)), sd(x).toFixed(2)]; }, re = (a: 'F' | 'N' | 'M') => (sd(E.map((e) => e[a][0] - e[a][1])) / Math.SQRT2).toFixed(2);
	console.log(`${E.length} healthy eyes; ${near.length} points within 7 deg ("near"), ${mid.length} points at 10-27 deg ("field").\n`);
	head('Comparison', 'Mean difference (dB)', 'SD between eyes (dB)'); row('Fovea minus field', ...d('F', 'M')); row('Near minus field', ...d('N', 'M')); row('Fovea minus near', ...d('F', 'N'));
	console.log(`\nTest-retest SD: fovea ${re('F')} dB, mean of near points ${re('N')} dB, mean of field points ${re('M')} dB.`);
}
