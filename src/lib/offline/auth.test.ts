/**
 * PHC parsing/verification is the only pure, network- and Dexie-free part of auth.ts, so it's what
 * gets unit-tested here: hash with the server's real native module (@node-rs/argon2) and verify with
 * the browser-safe pure-JS implementation (@noble/hashes) that offline login actually uses.
 */
import { hash } from '@node-rs/argon2';
import { describe, expect, it } from 'vitest';
import { parseArgon2idPhc, verifyArgon2id } from './auth';

describe('parseArgon2idPhc', () => {
	it('parses a real @node-rs/argon2 PHC string', async () => {
		const phc = await hash('correct horse battery staple');
		const parsed = parseArgon2idPhc(phc);
		expect(parsed.version).toBe(19);
		expect(parsed.memoryCostKib).toBe(19456);
		expect(parsed.timeCost).toBe(2);
		expect(parsed.parallelism).toBe(1);
		expect(parsed.salt).toHaveLength(16);
		expect(parsed.hash).toHaveLength(32);
	});

	it('rejects a string that is not an argon2id PHC hash', () => {
		expect(() => parseArgon2idPhc('not-a-hash')).toThrow();
		expect(() => parseArgon2idPhc('$argon2i$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA')).toThrow(); // argon2i, not id
	});
});

describe('verifyArgon2id', () => {
	it('accepts the correct password', async () => {
		const phc = await hash('correct horse battery staple');
		await expect(verifyArgon2id('correct horse battery staple', phc)).resolves.toBe(true);
	});

	it('rejects an incorrect password', async () => {
		const phc = await hash('correct horse battery staple');
		await expect(verifyArgon2id('wrong password', phc)).resolves.toBe(false);
	});

	it('honours non-default cost parameters embedded in the hash', async () => {
		const phc = await hash('another password', { memoryCost: 8192, timeCost: 3, parallelism: 2 });
		await expect(verifyArgon2id('another password', phc)).resolves.toBe(true);
		await expect(verifyArgon2id('wrong', phc)).resolves.toBe(false);
	});

	it('returns false rather than throwing for a malformed hash', async () => {
		await expect(verifyArgon2id('anything', 'garbage')).resolves.toBe(false);
	});
});
