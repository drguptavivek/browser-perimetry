/**
 * Shared row-fetching for `GET /api/exports/[entity].csv` and `.parquet`. Both formats export the
 * same five entities over the same site/date filter, so the repo calls and column lists live here
 * once instead of being duplicated per format.
 */
import type { AppRepos } from '../../db';

export type ExportEntity = 'test' | 'point_result' | 'presentation' | 'session_check' | 'device';

export const EXPORT_ENTITIES: readonly ExportEntity[] = ['test', 'point_result', 'presentation', 'session_check', 'device'];

export interface ExportFilter {
	siteId?: string;
	from?: string;
	to?: string;
}

/** Matches TestRepo.list's own clamp — see the same bound documented in dashboard.ts. */
const MAX_TESTS = 1000;

export const EXPORT_COLUMNS: Record<ExportEntity, readonly string[]> = {
	test: [
		'id', 'patientId', 'testDate', 'technicianId', 'deviceId', 'sessionCheckId', 'eye', 'nearCorrection', 'fixationTarget',
		'gridVariant', 'omittedPoints', 'viewingDistanceMm', 'backgroundFraction', 'cMaxDevice', 'cF', 'anchorStatus',
		'anchorPresentations', 'blindSpotXy', 'blindSpotStatus', 'reliable', 'flCount', 'flTotal', 'fpCount', 'fpTotal',
		'fnCount', 'fnTotal', 'pauses', 'abortReason', 'grossField', 'rangeLimited', 'fullscreenStatus', 'tier', 'priority', 'durationS',
		'appVersion', 'configVersion', 'syncStatus', 'startedAt', 'completedAt', 'displayGeometry', 'repeatOfTestId'
	],
	point_result: ['testId', 'pointId', 'classification', 'confidence', 'presentationsCount'],
	presentation: [
		'testId', 'seq', 'kind', 'pointId', 'xDeg', 'yDeg', 'xPx', 'yPx', 'contrast', 'rgbRendered', 'onsetMs', 'offsetMs',
		'stimulusDiameterDeg', 'windowMs', 'framesShown', 'frameIntervalMsMean', 'frameIntervalMsMax', 'responseMs', 'responseSource', 'isiMs', 'passNumber',
		'classificationPass'
	],
	session_check: ['id', 'deviceId', 'displayId', 'technicianId', 'gamma1', 'gamma2', 'gammaUsed', 'gammaSource', 'darkStepsOk', 'angleOk', 'ambientOk', 'timestamp'],
	device: ['id', 'siteId', 'label', 'diagonalIn', 'cssWidth', 'cssHeight', 'dpr', 'platform', 'userAgent', 'measuredRefreshHz', 'createdAt', 'lastSeen']
};

/** `device` has no date column in DeviceRepo; filter on `createdAt`'s date prefix in TS instead. */
function inDateRange(iso: string, from?: string, to?: string): boolean {
	const date = iso.slice(0, 10);
	if (from && date < from) return false;
	if (to && date > to) return false;
	return true;
}

export async function fetchExportRows(repos: AppRepos, entity: ExportEntity, filter: ExportFilter): Promise<Record<string, unknown>[]> {
	switch (entity) {
		case 'test':
			return (await repos.tests.list({ siteId: filter.siteId, from: filter.from, to: filter.to, limit: MAX_TESTS })) as unknown as Record<
				string,
				unknown
			>[];
		case 'session_check':
			return (await repos.sessionChecks.list(filter)) as unknown as Record<string, unknown>[];
		case 'device': {
			const devices = await repos.devices.list(filter.siteId);
			return devices.filter((d) => inDateRange(d.createdAt, filter.from, filter.to)) as unknown as Record<string, unknown>[];
		}
		case 'point_result':
		case 'presentation': {
			const tests = await repos.tests.list({ siteId: filter.siteId, from: filter.from, to: filter.to, limit: MAX_TESTS });
			const ids = tests.map((t) => t.id);
			const rows = entity === 'point_result' ? await repos.tests.pointResultsForTestIds(ids) : await repos.tests.presentationsForTestIds(ids);
			return rows as unknown as Record<string, unknown>[];
		}
	}
}
