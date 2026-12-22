/** GET /api/auth/me — the resolved session user, or 401 (hooks.server.ts already enforces this for every other /api/** route). */
import type { RequestHandler } from './$types';
import { toPublicUser } from '#lib/server/auth/publicUser.js';
import { errorJson } from '#lib/server/http.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return errorJson(401, 'Unauthorized');
	return Response.json({ user: toPublicUser(locals.user) });
};
