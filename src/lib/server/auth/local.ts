/**
 * Local (username/password) credential hashing. Argon2id via @node-rs/argon2, with explicit OWASP
 * baseline parameters (m=64 MiB, t=3, p=4) so the resulting PHC string is `$argon2id$v=19$m=65536,t=3,p=4$...`
 * — the client caches this hash (see `credentialCache` in the login response) and re-derives it
 * offline with a pure-JS argon2id implementation, so the format must stay stable.
 */
import { hash, verify } from '@node-rs/argon2';

// `algorithm` is deliberately omitted: @node-rs/argon2's Algorithm is an ambient `const enum`,
// which `verbatimModuleSyntax` (set by SvelteKit's generated tsconfig) refuses to inline. Argon2id
// is already the crate's default algorithm, so no option is needed to get it.
const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4 };

export async function hashPassword(password: string): Promise<string> {
	return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
	return verify(passwordHash, password);
}
