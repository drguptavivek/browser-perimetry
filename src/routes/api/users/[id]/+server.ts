/**
 * PATCH /api/users/[id] — admin-only (enforced in hooks.server.ts). Setting `active: false` is
 * the deactivation/revocation path: `/api/sync` starts reporting the id in `revokedUserIds` for
 * every device at that site on its next push.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Role } from '$lib/domain';
import { getRepos } from '$lib/db';
import { hashPassword } from '$lib/server/auth/local';
import { toPublicUser } from '$lib/server/auth/publicUser';
import { isBoolean, isNonEmptyString, isObject, isOneOf, optional } from '$lib/server/validation';
import { errorJson } from '$lib/server/http';

const ROLES: readonly Role[] = ['technician', 'supervisor', 'admin'];

export const PATCH: RequestHandler = async ({ params, request }) => {
	const body: unknown = await request.json().catch(() => null);
	if (
		!isObject(body) ||
		!optional(isOneOf(ROLES))(body.role) ||
		!optional(isBoolean)(body.active) ||
		!optional(isNonEmptyString)(body.password) ||
		!optional(isNonEmptyString)(body.siteId)
	) {
		return errorJson(400, 'Invalid patch body');
	}

	const repos = getRepos();
	const existing = await repos.users.byId(params.id);
	if (!existing) return errorJson(404, 'Not found');

	if (body.siteId && !(await repos.sites.byId(body.siteId))) return errorJson(400, 'Unknown siteId');

	await repos.users.update(params.id, {
		...(body.role ? { role: body.role } : {}),
		...(body.active !== undefined ? { active: body.active } : {}),
		...(body.siteId ? { siteId: body.siteId } : {}),
		...(body.password ? { passwordHash: await hashPassword(body.password) } : {})
	});

	const updated = await repos.users.byId(params.id);
	return json({ user: toPublicUser(updated!) });
};
