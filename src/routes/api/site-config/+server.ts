/**
 * GET/POST /api/site-config — supervisor-only (enforced in hooks.server.ts). Lists and proposes
 * site-learning config versions (protocol section 8); they only take effect once approved via
 * `PATCH /api/site-config/[id]`. A supervisor proposes only for their own site; an admin may target
 * any site with `siteId`.
 */
import { ulid } from 'ulid';
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { resolveSiteScope } from '#lib/server/auth/scope.js';
import { isNonEmptyString, isObject } from '#lib/server/validation.js';
import { errorJson } from '#lib/server/http.js';

export const GET: RequestHandler = async ({ url, locals }) => {
	const scope = resolveSiteScope(url, locals.user!);
	if (!scope) return errorJson(403, 'Forbidden');
	return Response.json(await getRepos().siteConfigs.list(scope.siteId));
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body: unknown = await request.json().catch(() => null);
	if (!isObject(body) || !isNonEmptyString(body.kind) || !isNonEmptyString(body.version) || body.payload === undefined) {
		return errorJson(400, 'kind, version, payload are required');
	}

	const targetSiteId = user.role === 'admin' && isNonEmptyString(body.siteId) ? body.siteId : user.siteId;
	const repos = getRepos();
	if (!(await repos.sites.byId(targetSiteId))) return errorJson(400, 'Unknown siteId');

	await repos.siteConfigs.propose({
		id: ulid(),
		siteId: targetSiteId,
		version: body.version,
		kind: body.kind,
		payload: body.payload,
		createdAt: new Date().toISOString()
	});
	return Response.json({ ok: true }, { status: 201 });
};
