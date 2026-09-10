/** The short-lived cookie carrying OIDC `state` + PKCE `code_verifier` between start and callback. */
export const OIDC_FLOW_COOKIE = 'oidc_flow';

export function oidcFlowCookieOptions(secure: boolean) {
	return { path: '/api/auth/oidc', httpOnly: true as const, sameSite: 'lax' as const, secure, maxAge: 600 };
}
