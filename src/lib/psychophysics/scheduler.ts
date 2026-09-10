/**
 * Presentation ordering: fully randomised, with consecutive stimuli in different quadrants.
 * Feasibility is guaranteed by forcing a pick from the largest remaining quadrant whenever it holds
 * at least half of the remaining points.
 */
import type { Rng } from './rng';
import type { EyePoint, Quadrant } from './types';

export function orderWithQuadrantConstraint<T extends { quadrant: Quadrant }>(
	items: readonly T[],
	rng: Rng,
	lastQuadrant: Quadrant | null = null
): T[] {
	const remaining = items.slice();
	const out: T[] = [];
	let last = lastQuadrant;
	while (remaining.length) {
		const counts = new Map<Quadrant, number>();
		for (const it of remaining) counts.set(it.quadrant, (counts.get(it.quadrant) ?? 0) + 1);
		let forced: Quadrant | null = null;
		for (const [q, n] of counts) if (n >= Math.ceil(remaining.length / 2) && q !== last) forced = q;
		let candidates = remaining.filter((it) => (forced ? it.quadrant === forced : it.quadrant !== last));
		if (candidates.length === 0) candidates = remaining; // only one quadrant left: constraint cannot hold
		const pick = rng.pick(candidates);
		remaining.splice(remaining.indexOf(pick), 1);
		out.push(pick);
		last = pick.quadrant;
	}
	return out;
}

/** Pick one item whose quadrant differs from `last` when any exists, else any item. Removes it from the queue. */
export function takeNextDifferentQuadrant<T extends { quadrant: Quadrant }>(
	queue: T[],
	last: Quadrant | null,
	rng: Rng
): T | undefined {
	if (queue.length === 0) return undefined;
	const candidates = queue.filter((it) => it.quadrant !== last);
	const pick = rng.pick(candidates.length ? candidates : queue);
	queue.splice(queue.indexOf(pick), 1);
	return pick;
}

export function jitteredIsi(rng: Rng, minMs: number, maxMs: number): number {
	return Math.round(rng.range(minMs, maxMs));
}

export function eyePointsFor(points: readonly EyePoint[], ids: Iterable<string>): EyePoint[] {
	const want = new Set(ids);
	return points.filter((p) => want.has(p.id));
}
