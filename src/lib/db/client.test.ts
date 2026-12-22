import { describe, expect, it } from 'vitest';
import { isPostgresUrl } from './client';

describe('isPostgresUrl', () => {
	it('accepts the two PostgreSQL URL schemes and rejects lookalikes', () => {
		expect(isPostgresUrl('postgres://user@host/db')).toBe(true);
		expect(isPostgresUrl('postgresql://user@host/db')).toBe(true);
		expect(isPostgresUrl('postgres+tls://user@host/db')).toBe(false);
		expect(isPostgresUrl('./data/perimetry.db')).toBe(false);
	});
});
