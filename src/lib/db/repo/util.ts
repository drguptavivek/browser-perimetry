/**
 * Small helpers shared by the repository implementations. Kept here (instead of duplicated per file)
 * because every repo needs the same three things: safe LIKE patterns, clamped page sizes, and
 * date-only range bounds for columns that store full ISO-8601 timestamps.
 */

/**
 * Build a bound LIKE pattern for a substring search. The value is always passed as a placeholder
 * (never interpolated into SQL text), so this is not an injection vector; `%`/`_` inside `query`
 * only widen the match, which is an acceptable trade-off for a free-text patient search box.
 */
export function likePattern(query: string): string {
	return `%${query}%`;
}

/** Clamp a caller-supplied page size to a sane, server-enforced range. */
export function clampLimit(limit: number | undefined, def: number, max: number): number {
	if (!limit || !Number.isFinite(limit) || limit < 1) return def;
	return Math.min(Math.floor(limit), max);
}

/**
 * Turn an inclusive `from`/`to` *date* (YYYY-MM-DD) filter into ISO-8601 UTC timestamp bounds
 * usable against a column that stores full timestamps (e.g. `session_check.timestamp`).
 * `to` is treated as inclusive of the whole day, so the returned upper bound is exclusive
 * (start of the following day). Either side may be omitted.
 */
export function dateRangeToTimestampBounds(from?: string, to?: string): { gte?: string; lt?: string } {
	const bounds: { gte?: string; lt?: string } = {};
	if (from) bounds.gte = `${from}T00:00:00.000Z`;
	if (to) {
		const next = new Date(`${to}T00:00:00.000Z`);
		next.setUTCDate(next.getUTCDate() + 1);
		bounds.lt = next.toISOString();
	}
	return bounds;
}

/** Split an array into chunks small enough to stay well under SQLite's bound-parameter limit. */
export function chunk<T>(items: readonly T[], size = 500): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}
