/** Real 24-2 fields as one "true" field per eye: the median of the repeated Humphrey tests at each point. */
import { readFileSync } from 'node:fs';
import { DEFAULT_CONFIG } from './.work/engine/psychophysics/config';
import { gridForEye } from './.work/engine/psychophysics/grid';
import { createRng } from './.work/engine/psychophysics/rng';
import { hillSlope } from './.work/engine/psychophysics/screening';
import { gaussian } from './.work/engine/psychophysics/simulation/observer';

export const WORK = new URL('./.work', import.meta.url).pathname;
export const load = (f: string) => JSON.parse(readFileSync(`${WORK}/data/${f}.json`, 'utf8'));
export const points = gridForEye('OD', DEFAULT_CONFIG.grid);
/** The 54 points and the app's ten extra central points. */
export const withCentral = gridForEye('OD', DEFAULT_CONFIG.grid, { central: true });
export const ids = points.map((p) => p.id);
/** Every point except the two beside the blind spot. */
export const scored = ids.filter((p) => p !== 'P26' && p !== 'P35');
export const centralFour = points.filter((p) => Math.abs(p.x) === 3 && Math.abs(p.y) === 3).map((p) => p.id);
export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
export const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
export const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
export const median = (a: number[]) => { const b = sorted(a), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };

export interface EyeRecord { age: number; db: Record<string, number>; md: number; abnormal: number; fold: 0 | 1; z: number }
function eyes(f: string): EyeRecord[] {
	const D = load(f), tests = new Map<string, number[]>(), rng = createRng(77);
	D.id.forEach((id: unknown, i: number) => { const k = `${id}|${D.eye[i]}`; tests.set(k, [...(tests.get(k) ?? []), i]); });
	return [...tests.values()].map((ix, j) => ({
		age: median(ix.map((i) => D.age[i])),
		db: Object.fromEntries(ids.map((p) => [p, median(ix.map((i) => D[`l${+p.slice(1)}`][i]))])),
		md: 0, abnormal: 0, fold: (j % 2) as 0 | 1, z: gaussian(rng, 0, 1)
	}));
}
/** Sensitivity at an extra central point: the standard points within 6.5 degrees, weighted by 1 / distance squared. */
export const extend = (e: EyeRecord): EyeRecord => ({ ...e, db: Object.fromEntries(withCentral.map((q) => {
	if (e.db[q.id] !== undefined) return [q.id, e.db[q.id]];
	const near = points.map((p) => [e.db[p.id], Math.hypot(p.x - q.x, p.y - q.y)]).filter(([, d]) => d < 6.5), w = near.map(([, d]) => 1 / d ** 2);
	return [q.id, near.reduce((s, [v], i) => s + v * w[i], 0) / w.reduce((s, v) => s + v, 0)];
})) });
/** The 62 points shown since protocol 1.8.0. */
export const standard62 = withCentral.filter((p) => p.id !== 'P26' && p.id !== 'P35');
export const normals = eyes('normals'), glaucoma = eyes('glaucoma');
/** Eyes from routine care at one hospital, any diagnosis (University of Washington). */
export const clinic = eyes('clinic');

// Age-adjusted mean deviation and number of points below the 5th percentile of the normal eyes.
const age0 = mean(normals.map((e) => e.age)), level = normals.map((e) => mean(scored.map((p) => e.db[p])));
export const dbPerYear = normals.reduce((a, e, i) => a + (e.age - age0) * (level[i] - mean(level)), 0) / normals.reduce((a, e) => a + (e.age - age0) ** 2, 0);
const adjusted = (e: EyeRecord, p: string) => e.db[p] - dbPerYear * (e.age - age0);
const normalMean = Object.fromEntries(scored.map((p) => [p, mean(normals.map((e) => adjusted(e, p)))]));
const p5 = Object.fromEntries(scored.map((p) => [p, sorted(normals.map((e) => adjusted(e, p)))[4]]));
for (const e of [...normals, ...glaucoma, ...clinic]) {
	e.md = mean(scored.map((p) => adjusted(e, p) - normalMean[p]));
	e.abnormal = scored.filter((p) => adjusted(e, p) < p5[p]).length;
}
/** Measured sensitivity minus the protocol's hill of vision (dB), both relative to the four central points. */
export function hillResiduals(E: EyeRecord[]): Record<string, number[]> {
	return Object.fromEntries(points.map((q) => [q.id, E.map((e) => e.db[q.id] - (mean(centralFour.map((p) => e.db[p])) - 10 * hillSlope(e.age) * (q.eccentricity - Math.hypot(3, 3))))]));
}
export function regionalOffsets(E: EyeRecord[]): Record<string, number> {
	const r = hillResiduals(E);
	return Object.fromEntries(ids.map((p) => [p, scored.includes(p) ? median(r[p]) : 0]));
}
