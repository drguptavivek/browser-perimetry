/**
 * POST /api/sync — the device's push. Every id inside the payload is a claim, not permission: a
 * patient's declared `siteId` and a session check/test's `technicianId` must match the
 * authenticated operator before anything is written, so one compromised device cannot attribute
 * data to another site or user.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { handleSyncPush } from '$lib/server/sync';
import { explainSyncPushRequest, isSyncPushRequest, normaliseLegacyPayload } from '$lib/server/validation';
import { errorJson } from '$lib/server/http';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;
	const body: unknown = await request.json().catch(() => null);
	const payload = normaliseLegacyPayload(body, user.id);
	if (!isSyncPushRequest(payload)) return errorJson(400, `Malformed sync payload: ${explainSyncPushRequest(payload)}`);

	const ownsPayload =
		payload.patients.every((p) => p.siteId === user.siteId) &&
		payload.sessionChecks.every((c) => c.technicianId === user.id) &&
		payload.tests.every((b) => b.test.technicianId === user.id);
	if (!ownsPayload) return errorJson(403, 'Sync payload references another user or site');

	const result = await handleSyncPush(getRepos(), payload, new Date());
	return json(result);
};
