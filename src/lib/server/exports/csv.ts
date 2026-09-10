/** CSV serialization for `GET /api/exports/[entity].csv`, with RFC 4180 quoting. */

function toCell(value: unknown): string {
	if (value === null || value === undefined) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return JSON.stringify(value); // arrays/objects such as omittedPoints, blindSpotXy, rgbRendered
}

export function csvEscapeField(raw: string): string {
	return /[",\r\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

function csvLine(columns: readonly string[], row: Record<string, unknown> | null): string {
	const cells = row === null ? columns : columns.map((c) => toCell(row[c]));
	return cells.map(csvEscapeField).join(',');
}

/** A pull-based byte stream: the header, then one row per pull. Backpressure-friendly on the wire. */
export function createCsvStream(rows: readonly Record<string, unknown>[], columns: readonly string[]): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	let i = -1; // -1 = header row, then 0..rows.length-1
	return new ReadableStream<Uint8Array>({
		pull(controller) {
			if (i >= rows.length) {
				controller.close();
				return;
			}
			const line = i === -1 ? csvLine(columns, null) : csvLine(columns, rows[i]);
			controller.enqueue(encoder.encode(line + '\r\n'));
			i++;
		}
	});
}
