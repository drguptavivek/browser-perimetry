/**
 * GET /api/patients?uhid=&q=&siteId= — site-scoped patient lookup. A technician is confined to
 * their own site; supervisor/admin may pass `siteId` to look at another site.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { hasRole } from '$lib/server/auth/roles';
import { errorJson } from '$lib/server/http';

export const GET: RequestHandler = async ({ url, locals }) => {
	const user = locals.user!; // hooks.server.ts guarantees this for every /api/** route but /api/auth/**
	const requestedSiteId = url.searchParams.get('siteId');
	if (requestedSiteId && requestedSiteId !== user.siteId && !hasRole(user.role, 'supervisor')) {
		return errorJson(403, 'Forbidden');
	}
	const siteId = requestedSiteId && hasRole(user.role, 'supervisor') ? requestedSiteId : user.siteId;

	const repos = getRepos();
	const id = url.searchParams.get('id');
	if (id) {
		const patient = await repos.patients.byId(id);
		return json(patient?.siteId === siteId ? [patient] : []);
	}
	const uhid = url.searchParams.get('uhid');
	if (uhid) {
		const patient = await repos.patients.byUhid(siteId, uhid);
		return json(patient ? [patient] : []);
	}

	const q = url.searchParams.get('q')?.trim() ?? '';
	if (!q) return json([]);
	return json(await repos.patients.search(siteId, q));
};
