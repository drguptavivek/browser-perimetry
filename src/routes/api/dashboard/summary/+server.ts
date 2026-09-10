/** GET /api/dashboard/summary?siteId=&from=&to= — supervisor-only (enforced in hooks.server.ts). */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { buildDashboardSummary } from '$lib/server/dashboard';
import { resolveSiteScope } from '$lib/server/auth/scope';
import { errorJson } from '$lib/server/http';

export const GET: RequestHandler = async ({ url, locals }) => {
	const scope = resolveSiteScope(url, locals.user!);
	if (!scope) return errorJson(403, 'Forbidden');

	const from = url.searchParams.get('from') ?? undefined;
	const to = url.searchParams.get('to') ?? undefined;

	const summary = await buildDashboardSummary(getRepos(), { siteId: scope.siteId, from, to });
	return json(summary);
};
