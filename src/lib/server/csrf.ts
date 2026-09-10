/**
 * Origin check for cookie-authenticated, state-changing requests. The session cookie is
 * SameSite=lax, which already blocks it from riding along on a cross-site POST, but we check the
 * Origin header too so a mutating request is rejected outright rather than silently falling back
 * to an anonymous session.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isMutating(method: string): boolean {
	return !SAFE_METHODS.has(method.toUpperCase());
}

/** True if the request carries an Origin header that does not match the request's own origin. */
export function originMismatch(request: Request, url: URL): boolean {
	const origin = request.headers.get('origin');
	if (!origin) return false;
	try {
		return new URL(origin).origin !== url.origin;
	} catch {
		return true;
	}
}
