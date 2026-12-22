/**
 * GET /api/auth/oidc/callback — completes the Authorization Code + PKCE exchange, provisions the
 * user on first login, and sets the session cookie. Any failure (missing/garbled flow cookie, code
 * exchange failure, no recognized role/site claim) is a generic sign-in failure to the browser;
 * specifics go to the log only.
 */
import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { completeOidcCallback, provisionOidcUser } from '#lib/server/auth/oidc.js';
import { createUserSession, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/auth/session.js';
import { OIDC_FLOW_COOKIE } from '#lib/server/auth/oidcFlowCookie.js';
import { errorJson } from '#lib/server/http.js';

interface OidcFlow {
	state: string;
	codeVerifier: string;
}

function parseFlow(raw: string | undefined): OidcFlow | null {
	if (!raw) return null;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (
			typeof parsed === 'object' &&
			parsed !== null &&
			typeof (parsed as OidcFlow).state === 'string' &&
			typeof (parsed as OidcFlow).codeVerifier === 'string'
		) {
			return parsed as OidcFlow;
		}
		return null;
	} catch {
		return null;
	}
}

export const GET: RequestHandler = async ({ url, cookies }) => {
	const flow = parseFlow(cookies.get(OIDC_FLOW_COOKIE));
	cookies.delete(OIDC_FLOW_COOKIE, { path: '/api/auth/oidc' });
	if (!flow) return errorJson(400, 'Missing or invalid OIDC sign-in state');

	const claims = await completeOidcCallback(url, flow).catch((err: unknown) => {
		console.error('OIDC callback failed', err);
		return null;
	});
	if (!claims) return errorJson(401, 'OIDC sign-in failed');

	const repos = getRepos();
	const user = await provisionOidcUser(repos, claims).catch((err: unknown) => {
		console.error('OIDC user provisioning failed', err);
		return null;
	});
	if (!user || !user.active) return errorJson(403, 'OIDC sign-in is not permitted for this account');

	const session = await createUserSession(repos, user.id);
	cookies.set(SESSION_COOKIE, session.id, sessionCookieOptions(url.protocol === 'https:'));
	redirect(302, '/');
};
