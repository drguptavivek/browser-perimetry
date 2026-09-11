/**
 * Parquet serialization for `GET /api/exports/[entity].parquet`, via hyparquet-writer. Column
 * names/order match the CSV export (`EXPORT_COLUMNS`); JSON-ish fields (omittedPoints,
 * blindSpotXy, rgbRendered) are stored as JSON strings rather than relying on the writer's own
 * variant/shredding support, so both export formats represent them identically.
 */
import { parquetWriteBuffer } from 'hyparquet-writer';
import type { BasicType, ColumnSource } from 'hyparquet-writer';
import type { ExportEntity } from './rows';
import { EXPORT_COLUMNS } from './rows';

const NULLABLE: Record<ExportEntity, ReadonlySet<string>> = {
	test: new Set(['abortReason', 'completedAt', 'grossField', 'displayGeometry', 'repeatOfTestId']),
	point_result: new Set(),
	presentation: new Set(['pointId', 'xPx', 'yPx', 'contrast', 'rgbRendered', 'responseMs', 'responseSource', 'classificationPass']),
	session_check: new Set(['displayId']),
	device: new Set(['measuredRefreshHz'])
};

const BOOLEAN_COLUMNS: Record<ExportEntity, ReadonlySet<string>> = {
	test: new Set(['nearCorrection', 'reliable', 'rangeLimited', 'priority']),
	point_result: new Set(),
	presentation: new Set(),
	session_check: new Set(['darkStepsOk', 'angleOk', 'ambientOk']),
	device: new Set()
};

const NUMBER_COLUMNS: Record<ExportEntity, ReadonlySet<string>> = {
	test: new Set([
		'viewingDistanceMm', 'backgroundFraction', 'cMaxDevice', 'cF', 'anchorPresentations', 'flCount', 'flTotal', 'fpCount',
		'fpTotal', 'fnCount', 'fnTotal', 'pauses', 'durationS'
	]),
	point_result: new Set(['presentationsCount']),
	presentation: new Set([
		'seq', 'xDeg', 'yDeg', 'xPx', 'yPx', 'contrast', 'onsetMs', 'offsetMs', 'framesShown', 'frameIntervalMsMean',
		'frameIntervalMsMax', 'responseMs', 'isiMs', 'passNumber'
	]),
	session_check: new Set(['gamma1', 'gamma2', 'gammaUsed']),
	device: new Set(['diagonalIn', 'cssWidth', 'cssHeight', 'dpr', 'measuredRefreshHz'])
};

function columnType(entity: ExportEntity, name: string): Extract<BasicType, 'STRING' | 'DOUBLE' | 'BOOLEAN'> {
	if (BOOLEAN_COLUMNS[entity].has(name)) return 'BOOLEAN';
	if (NUMBER_COLUMNS[entity].has(name)) return 'DOUBLE';
	return 'STRING';
}

function toParquetValue(type: BasicType, value: unknown): unknown {
	if (value === null || value === undefined) return null;
	if (type === 'STRING' && typeof value !== 'string') return JSON.stringify(value);
	return value;
}

export function createParquetBuffer(entity: ExportEntity, rows: readonly Record<string, unknown>[]): ArrayBuffer {
	const columns = EXPORT_COLUMNS[entity];
	const columnData: ColumnSource[] = columns.map((name) => {
		const type = columnType(entity, name);
		return { name, type, nullable: NULLABLE[entity].has(name), data: rows.map((r) => toParquetValue(type, r[name])) };
	});
	return parquetWriteBuffer({ columnData });
}
