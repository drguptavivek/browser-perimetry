/** POST /api/reprocess — supervisor-only (enforced in hooks.server.ts); body `{ testIds: string[], config: ConfigBundle }`. */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { reprocessTests } from '#lib/server/reprocess.js';
import { testsInScope } from '#lib/server/auth/scope.js';
import { arrayOf, coerceConfigBundle, isNonEmptyString, isObject } from '#lib/server/validation.js';
import { errorJson } from '#lib/server/http.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	const body: unknown = await request.json().catch(() => null);
	if (!isObject(body) || !arrayOf(isNonEmptyString, 200)(body.testIds)) {
		return errorJson(400, 'testIds: string[] is required');
	}

	const repos = getRepos();
	const allowedIds = await testsInScope(repos, body.testIds, locals.user!);
	if (allowedIds.length === 0) return Response.json({ results: [] });

	const config = coerceConfigBundle(body.config);
	const results = await reprocessTests(repos, allowedIds, config);
	return Response.json({ results });
};
