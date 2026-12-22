/** POST /api/auth/logout — destroys the session row and clears the cookie. Always 204, even if already logged out. */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { destroySession, SESSION_COOKIE } from '#lib/server/auth/session.js';

export const POST: RequestHandler = async ({ cookies }) => {
	const sessionId = cookies.get(SESSION_COOKIE);
	if (sessionId) {
		await destroySession(getRepos(), sessionId);
		cookies.delete(SESSION_COOKIE, { path: '/' });
	}
	return new Response(null, { status: 204 });
};
