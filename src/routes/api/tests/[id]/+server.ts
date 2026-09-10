/** GET /api/tests/[id] — a single test's full bundle, site-scoped. 404 (not 403) when out of scope, to avoid confirming existence. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { testAccess } from '$lib/server/auth/scope';
import { errorJson } from '$lib/server/http';

export const GET: RequestHandler = async ({ params, locals }) => {
	const repos = getRepos();
	const access = await testAccess(repos, params.id, locals.user!);
	if (!access.allowed) return errorJson(404, 'Not found');

	const bundle = await repos.tests.bundle(params.id);
	if (!bundle) return errorJson(404, 'Not found');
	return json(bundle);
};
