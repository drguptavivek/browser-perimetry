/**
 * Session cookie mechanics shared by hooks.server.ts and the auth routes. Sessions are rows in
 * `auth_session` (12 h TTL); the cookie only carries the opaque session id.
 */
import type { UserRecord } from '../../domain';
import type { Repos } from '../../db/repositories';

export const SESSION_COOKIE = 'session';
export const SESSION_TTL_HOURS = 12;

export interface SessionCookieOptions {
	path: string;
	httpOnly: true;
	sameSite: 'lax';
	secure: boolean;
	maxAge: number;
}

export function sessionCookieOptions(secure: boolean): SessionCookieOptions {
	return { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: SESSION_TTL_HOURS * 60 * 60 };
}

export async function createUserSession(repos: Repos, userId: string): Promise<{ id: string; expiresAt: string }> {
	return repos.sessions.create(userId, SESSION_TTL_HOURS);
}

/** Resolves the user for a session cookie value, or null if absent, unknown, or expired. */
export async function resolveUserFromSessionCookie(repos: Repos, sessionId: string | undefined | null): Promise<UserRecord | null> {
	if (!sessionId) return null;
	return repos.sessions.userForSession(sessionId);
}

export async function destroySession(repos: Repos, sessionId: string | undefined | null): Promise<void> {
	if (!sessionId) return;
	await repos.sessions.destroy(sessionId);
}
