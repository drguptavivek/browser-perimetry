/** GET /api/exports/[entity].csv?siteId=&from=&to= — supervisor-only (enforced in hooks.server.ts). */
import type { RequestHandler } from './$types';
import { getRepos } from '$lib/db';
import { EXPORT_COLUMNS, EXPORT_ENTITIES, fetchExportRows, type ExportEntity } from '$lib/server/exports/rows';
import { createCsvStream } from '$lib/server/exports/csv';
import { resolveSiteScope } from '$lib/server/auth/scope';
import { errorJson } from '$lib/server/http';

function isExportEntity(v: string): v is ExportEntity {
	return (EXPORT_ENTITIES as readonly string[]).includes(v);
}

export const GET: RequestHandler = async ({ params, url, locals }) => {
	if (!isExportEntity(params.entity)) return errorJson(404, 'Unknown export entity');
	const scope = resolveSiteScope(url, locals.user!);
	if (!scope) return errorJson(403, 'Forbidden');

	const from = url.searchParams.get('from') ?? undefined;
	const to = url.searchParams.get('to') ?? undefined;

	const rows = await fetchExportRows(getRepos(), params.entity, { siteId: scope.siteId, from, to });
	const stream = createCsvStream(rows, EXPORT_COLUMNS[params.entity]);
	return new Response(stream, {
		headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${params.entity}.csv"` }
	});
};
