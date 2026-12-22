/** A record violates a repository invariant; automatic retries cannot repair it. */
export class RepositoryConflictError extends Error {}

/** Unknown failures remain retryable; only explicit record constraints are permanent. */
export function isPermanentWriteError(error: unknown): boolean {
	const visited = new Set<unknown>();
	let current = error;
	while (current && typeof current === 'object' && !visited.has(current)) {
		visited.add(current);
		if (current instanceof RepositoryConflictError) return true;
		const { code, cause } = current as { code?: unknown; cause?: unknown };
		if (typeof code === 'string' && (code.startsWith('SQLITE_CONSTRAINT') || /^2[23][0-9A-Z]{3}$/.test(code))) return true;
		current = cause;
	}
	return false;
}
