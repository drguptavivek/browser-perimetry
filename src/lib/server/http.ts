/** Small response helpers shared by the API routes. */
import { json } from '@sveltejs/kit';

export function errorJson(status: number, message: string) {
	return json({ error: message }, { status });
}

/** Clamps a `?limit=` query param the same way across list endpoints. */
export function parseLimit(url: URL, def: number, max: number): number {
	const raw = Number(url.searchParams.get('limit'));
	if (!Number.isFinite(raw) || raw < 1) return def;
	return Math.min(Math.floor(raw), max);
}
