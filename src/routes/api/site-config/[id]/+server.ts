/** PATCH /api/site-config/[id] — approve a proposed config; body `{ status: "approved" }`. Site-scoped like the other supervisor tools. */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { canAccessSite } from '#lib/server/auth/scope.js';
import { isObject } from '#lib/server/validation.js';
import { errorJson } from '#lib/server/http.js';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const body: unknown = await request.json().catch(() => null);
	if (!isObject(body) || body.status !== 'approved') return errorJson(400, 'status must be "approved"');

	const repos = getRepos();
	const config = await repos.siteConfigs.byId(params.id);
	if (!config) return errorJson(404, 'Not found');
	if (!canAccessSite(locals.user!, config.siteId)) return errorJson(404, 'Not found');

	const approved = await repos.siteConfigs.approve(params.id, locals.user!.id, new Date().toISOString());
	return Response.json(approved);
};
