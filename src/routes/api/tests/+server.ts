/** GET /api/tests?patientId=&siteId=&from=&to=&limit= — site-scoped test listing. */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { hasRole } from '$lib/server/auth/roles';
import { errorJson, parseLimit } from '$lib/server/http';

export const GET: RequestHandler = async ({ url, locals }) => {
	const user = locals.user!;
	const repos = getRepos();

	const requestedSiteId = url.searchParams.get('siteId');
	if (requestedSiteId && requestedSiteId !== user.siteId && !hasRole(user.role, 'supervisor')) return errorJson(403, 'Forbidden');
	const siteId = requestedSiteId && hasRole(user.role, 'supervisor') ? requestedSiteId : user.siteId;

	const patientId = url.searchParams.get('patientId') ?? undefined;
	if (patientId) {
		const patient = await repos.patients.byId(patientId);
		if (!patient || (patient.siteId !== siteId && user.role !== 'admin')) return errorJson(404, 'Patient not found');
	}

	const from = url.searchParams.get('from') ?? undefined;
	const to = url.searchParams.get('to') ?? undefined;
	const limit = parseLimit(url, 100, 500);

	const tests = await repos.tests.list({ siteId, patientId, from, to, limit });
	return json(tests);
};
