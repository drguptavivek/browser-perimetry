/**
 * GET /api/auth/oidc/start — begins the Authorization Code + PKCE flow. State and the PKCE code
 * verifier travel in a short-lived, scoped cookie (10 min, path-limited to /api/auth/oidc) rather
 * than server-side storage, since there is nothing to key it by before the user has a session.
 */
import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { buildOidcStartUrl, oidcConfigured, resolveRedirectUri } from '#lib/server/auth/oidc.js';
import { errorJson } from '#lib/server/http.js';
import { OIDC_FLOW_COOKIE, oidcFlowCookieOptions } from '#lib/server/auth/oidcFlowCookie.js';

export const GET: RequestHandler = async ({ url, cookies }) => {
	if (!oidcConfigured()) return errorJson(501, 'OIDC is not configured');

	const redirectUri = resolveRedirectUri(url);
	const { url: authUrl, state, codeVerifier } = await buildOidcStartUrl(redirectUri);
	cookies.set(OIDC_FLOW_COOKIE, JSON.stringify({ state, codeVerifier }), oidcFlowCookieOptions(url.protocol === 'https:'));

	redirect(302, authUrl, { external: true });
};
