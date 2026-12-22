/**
 * Resolves `locals.user` from the session cookie, then gates `/api/**` (everything except
 * `/api/auth/**`, which is public): 401 with no session, 403 if the route needs a higher role. A
 * CSRF origin check runs first for any mutating `/api/**` request. The nightly backup scheduler is
 * started once here, at server boot, when `BACKUP_ENABLED=1`.
 */
import type { Handle } from '@sveltejs/kit/hooks';
import { getRepos } from '#lib/db/index.js';
import { SESSION_COOKIE, resolveUserFromSessionCookie } from '#lib/server/auth/session.js';
import { isAuthorized } from '#lib/server/auth/accessControl.js';
import { isMutating, originMismatch } from '#lib/server/csrf.js';
import { scheduleNightlyBackup } from '#lib/server/backup.js';

scheduleNightlyBackup();

function jsonError(status: number, message: string): Response {
	return new Response(JSON.stringify({ error: message }), { status, headers: { 'content-type': 'application/json' } });
}

let lastSessionPurge = 0;
function purgeSessionsPeriodically(repos: ReturnType<typeof getRepos>): void {
	const now = Date.now();
	if (now - lastSessionPurge < 60 * 60 * 1000) return;
	lastSessionPurge = now;
	void repos.sessions.purgeExpired().catch((err) => console.error('session purge failed', err));
}

export const handle: Handle = async ({ event, resolve }) => {
	// Optional static assets probed by the client (audio clips, favicon): answer a plain 404 instead of
	// rendering an error page for them.
	if (event.url.pathname.startsWith('/audio/') || event.url.pathname === '/favicon.ico') {
		return new Response(null, { status: 404 });
	}
	// No route matches: answer 404 directly. (Rendering SvelteKit's error page for an unmatched path fails
	// in this app because the operator routes are client-only.)
	if (event.route.id === null) {
		return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
	}
	const repos = getRepos();
	purgeSessionsPeriodically(repos);
	const sessionId = event.cookies.get(SESSION_COOKIE);
	event.locals.user = await resolveUserFromSessionCookie(repos, sessionId);

	const { pathname } = event.url;
	if (pathname.startsWith('/api/')) {
		if (isMutating(event.request.method) && originMismatch(event.request, event.url)) {
			return jsonError(403, 'Origin mismatch');
		}

		if (!pathname.startsWith('/api/auth/')) {
			const user = event.locals.user;
			if (!user || !user.active) return jsonError(401, 'Unauthorized');
			if (!isAuthorized(user.role, pathname)) return jsonError(403, 'Forbidden');
		}
	}

	return resolve(event);
};
