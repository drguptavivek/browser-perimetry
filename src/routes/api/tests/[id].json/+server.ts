/** GET /api/tests/[id].json — JSON export: the full bundle plus the config bundle currently in effect. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { testAccess } from '$lib/server/auth/scope';
import { errorJson } from '$lib/server/http';
import { DEFAULT_CONFIG, configVersion } from '$lib/psychophysics/config';

export const GET: RequestHandler = async ({ params, locals }) => {
	const repos = getRepos();
	const access = await testAccess(repos, params.id, locals.user!);
	if (!access.allowed) return errorJson(404, 'Not found');

	const bundle = await repos.tests.bundle(params.id);
	if (!bundle) return errorJson(404, 'Not found');

	return json({
		...bundle,
		configSnapshot: DEFAULT_CONFIG,
		currentConfigVersion: configVersion()
	});
};
