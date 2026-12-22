import { describe, expect, it } from 'vitest';
import { isPermanentWriteError, RepositoryConflictError } from '../db/errors';

describe('sync error classification', () => {
	it('recognises wrapped constraints for both database engines', () => {
		for (const code of ['23503', '23505', '22003', '22P02', 'SQLITE_CONSTRAINT_FOREIGNKEY', 'SQLITE_CONSTRAINT_UNIQUE']) {
			expect(isPermanentWriteError(new Error('query failed', { cause: { code } }))).toBe(true);
		}
		expect(isPermanentWriteError(new RepositoryConflictError('invariant'))).toBe(true);
	});
	it('retries operational, unknown, and cyclic errors', () => {
		for (const code of ['SQLITE_BUSY', 'SQLITE_IOERR', '40001', '40P01', '08006', '57P01']) {
			expect(isPermanentWriteError({ cause: { code } })).toBe(false);
		}
		const cyclic: { cause?: unknown } = {};
		cyclic.cause = cyclic;
		expect(isPermanentWriteError(cyclic)).toBe(false);
		expect(isPermanentWriteError(new Error('unknown'))).toBe(false);
	});
});
