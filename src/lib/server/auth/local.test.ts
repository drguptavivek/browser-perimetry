import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './local';

describe('local password hashing', () => {
	it('produces a PHC-format argon2id hash and round-trips through verify', async () => {
		const hash = await hashPassword('correct horse battery staple');
		expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
		expect(await verifyPassword(hash, 'correct horse battery staple')).toBe(true);
	});

	it('rejects the wrong password', async () => {
		const hash = await hashPassword('correct horse battery staple');
		expect(await verifyPassword(hash, 'wrong password')).toBe(false);
	});
});
