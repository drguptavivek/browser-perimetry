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
		payload.sessionChecks.every((c) => c.technicianId === user.id && c.deviceId === payload.deviceId) &&
		payload.tests.every((b) => b.test.technicianId === user.id && b.test.deviceId === payload.deviceId);
	if (!ownsPayload) return errorJson(403, 'Sync payload references another user, site or device');
	// A device belongs to one site: a known device must be the pusher's own site's device.
	const device = await getRepos().devices.byId(payload.deviceId);
	if (device && device.siteId !== user.siteId) return errorJson(403, 'Device belongs to another site');

	const result = await handleSyncPush(getRepos(), payload, new Date(), user.siteId);
	return json(result);
};
