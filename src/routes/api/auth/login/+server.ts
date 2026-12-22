/**
 * POST /api/auth/login — local username/password. Returns the user plus `credentialCache`
 * (the PHC-format password hash) so the device can verify offline; see docs/ARCHITECTURE.md
 * §Auth model. Errors are deliberately generic ("Invalid credentials") regardless of whether the
 * username, password, or account status was the problem.
 */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { verifyPassword } from '#lib/server/auth/local.js';
import { createUserSession, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/auth/session.js';
import { toPublicUser } from '#lib/server/auth/publicUser.js';
import { errorJson } from '#lib/server/http.js';
import { isObject, isNonEmptyString } from '#lib/server/validation.js';

export const POST: RequestHandler = async ({ request, cookies, url }) => {
	const body: unknown = await request.json().catch(() => null);
	if (!isObject(body) || !isNonEmptyString(body.username) || !isNonEmptyString(body.password)) {
		return errorJson(400, 'username and password are required');
	}

	const repos = getRepos();
	const user = await repos.users.byUsername(body.username);
	if (!user || !user.passwordHash || !user.active) return errorJson(401, 'Invalid credentials');

	const ok = await verifyPassword(user.passwordHash, body.password);
	if (!ok) return errorJson(401, 'Invalid credentials');

	const session = await createUserSession(repos, user.id);
	// `Secure` follows the configured origin (adapter-node's ORIGIN), not the build mode: a Secure cookie
	// on an http origin is dropped by WebKit (Chromium and Firefox exempt localhost), which locked every
	// WebKit e2e run out at login.
	cookies.set(SESSION_COOKIE, session.id, sessionCookieOptions(url.protocol === 'https:'));

	return Response.json({ user: toPublicUser(user), credentialCache: { passwordHash: user.passwordHash } });
};
