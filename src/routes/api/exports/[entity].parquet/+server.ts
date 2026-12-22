/** GET /api/exports/[entity].parquet?siteId=&from=&to= — supervisor-only (enforced in hooks.server.ts). */
import type { RequestHandler } from './$types';
import { getRepos } from '#lib/db/index.js';
import { EXPORT_ENTITIES, fetchExportRows, type ExportEntity } from '#lib/server/exports/rows.js';
import { createParquetBuffer } from '#lib/server/exports/parquet.js';
import { resolveSiteScope } from '#lib/server/auth/scope.js';
import { errorJson } from '#lib/server/http.js';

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
	const buffer = createParquetBuffer(params.entity, rows);
	return new Response(buffer, {
		headers: { 'content-type': 'application/vnd.apache.parquet', 'content-disposition': `attachment; filename="${params.entity}.parquet"` }
	});
};
