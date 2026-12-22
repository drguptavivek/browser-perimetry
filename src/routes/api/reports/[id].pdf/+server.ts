/** GET /api/reports/[id].pdf — server-rendered patient report (site-scoped, same rule as /api/tests/[id]). */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { testAccess } from '#lib/server/auth/scope.js';
import { renderReportPdf } from '#lib/server/report/pdf.js';
import { errorJson } from '#lib/server/http.js';

export const GET: RequestHandler = async ({ params, locals }) => {
	const repos = getRepos();
	const access = await testAccess(repos, params.id, locals.user!);
	if (!access.allowed) return errorJson(404, 'Not found');

	const bundle = await repos.tests.bundle(params.id);
	if (!bundle) return errorJson(404, 'Not found');

	const [patient, site, technician, device, sessionCheck] = await Promise.all([
		repos.patients.byId(bundle.test.patientId),
		access.siteId ? repos.sites.byId(access.siteId) : Promise.resolve(null),
		repos.users.byId(bundle.test.technicianId),
		repos.devices.byId(bundle.test.deviceId),
		repos.sessionChecks.byId(bundle.test.sessionCheckId)
	]);
	if (!patient || !site || !technician || !device || !sessionCheck) return errorJson(404, 'Not found');

	const pdf = await renderReportPdf({
		test: bundle.test,
		pointResults: bundle.pointResults,
		patient,
		site,
		technicianUsername: technician.username,
		presentations: bundle.presentations,
		deviceLabel: device.label,
		sessionCheck
	});

	// Node's fetch/Response accepts a Buffer as a body at runtime; only the DOM-lib BodyInit type
	// (written against Uint8Array<ArrayBuffer>, not Node's Buffer<ArrayBufferLike>) disagrees.
	return new Response(pdf as unknown as BodyInit, {
		headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="report-${params.id}.pdf"` }
	});
};
