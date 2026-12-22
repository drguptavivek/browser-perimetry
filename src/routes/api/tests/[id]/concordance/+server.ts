/** POST /api/tests/[id]/concordance — supervisor-only (enforced in hooks.server.ts); body `{ discSectors: string[] }`. */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { testAccess } from '#lib/server/auth/scope.js';
import { assessConcordance } from '#lib/server/concordance.js';
import { arrayOf, isNonEmptyString, isObject } from '#lib/server/validation.js';
import { errorJson } from '#lib/server/http.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const repos = getRepos();
	const access = await testAccess(repos, params.id, locals.user!);
	if (!access.allowed) return errorJson(404, 'Not found');

	const body: unknown = await request.json().catch(() => null);
	if (!isObject(body) || !arrayOf(isNonEmptyString, 50)(body.discSectors)) {
		return errorJson(400, 'discSectors: string[] is required');
	}

	const result = await assessConcordance(repos, params.id, body.discSectors);
	if (!result) return errorJson(404, 'Not found');
	return Response.json(result);
};
