/** GET/POST /api/users — admin-only (enforced in hooks.server.ts). Password hashes never leave this module. */
import { json } from '@sveltejs/kit';
import { ulid } from 'ulid';
import type { RequestHandler } from './$types';
import type { Role, UserRecord } from '$lib/domain';
import { getRepos } from '$lib/db';
import { hashPassword } from '$lib/server/auth/local';
import { toPublicUser } from '$lib/server/auth/publicUser';
import { isNonEmptyString, isObject, isOneOf } from '$lib/server/validation';
import { errorJson } from '$lib/server/http';

const ROLES: readonly Role[] = ['technician', 'supervisor', 'admin'];

export const GET: RequestHandler = async ({ url }) => {
	const siteId = url.searchParams.get('siteId') ?? undefined;
	const users = await getRepos().users.list(siteId);
	return json(users.map(toPublicUser));
};

export const POST: RequestHandler = async ({ request }) => {
	const body: unknown = await request.json().catch(() => null);
	if (
		!isObject(body) ||
		!isNonEmptyString(body.username) ||
		!isNonEmptyString(body.password) ||
		!isOneOf(ROLES)(body.role) ||
		!isNonEmptyString(body.siteId)
	) {
		return errorJson(400, 'username, password, role, siteId are required');
	}

	const repos = getRepos();
	const site = await repos.sites.byId(body.siteId);
	if (!site) return errorJson(400, 'Unknown siteId');
	if (await repos.users.byUsername(body.username)) return errorJson(409, 'Username already exists');

	const user: UserRecord = {
		id: ulid(),
		username: body.username,
		passwordHash: await hashPassword(body.password),
		oidcSubject: null,
		role: body.role,
		siteId: body.siteId,
		active: true,
		createdAt: new Date().toISOString()
	};
	await repos.users.create(user);
	return json({ user: toPublicUser(user) }, { status: 201 });
};
