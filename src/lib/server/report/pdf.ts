/**
 * Server-rendered patient report (`GET /api/reports/[id].pdf`). Deterministic: the PDF's
 * CreationDate is pinned to the test's own `completedAt` (falling back to `startedAt`), rather than
 * wall-clock "now", so re-rendering the same test produces byte-identical output.
 */
import PDFDocument from 'pdfkit';
import { TIER_ACTION } from '../../psychophysics/classification';
import { gridForVariant } from '../../psychophysics/grid';
import type { EyePoint } from '../../psychophysics/types';
import type { PatientRecord, PointResultRow, SessionCheckRecord, SiteRecord, TestRecord } from '../../domain';

export interface ReportData {
	test: TestRecord;
	pointResults: PointResultRow[];
	patient: PatientRecord;
	site: SiteRecord;
	technicianUsername: string;
	deviceLabel: string;
	sessionCheck: SessionCheckRecord;
}

const PAGE = { width: 595.28, height: 841.89, margin: 40 };
const INK = '#111111';
const MUTED = '#555555';
const TIER_COLORS: Record<TestRecord['tier'], string> = { RED: '#c0392b', AMBER: '#d68910', GREEN: '#1e8449', RETEST: '#7f8c8d' };

function pct(n: number, d: number): string {
	return d > 0 ? `${Math.round((n / d) * 100)}%` : 'n/a';
}

function drawHeader(doc: PDFKit.PDFDocument, data: ReportData): number {
	const { test, patient, site } = data;
	let y = PAGE.margin;
	doc.fontSize(16).fillColor(INK).text('24-2 Perimetry Screening Report', PAGE.margin, y);
	y += 22;
	doc.fontSize(9).fillColor(MUTED).text(`${site.name} (${site.code})`, PAGE.margin, y);
	y += 18;

	const col2 = PAGE.margin + 280;
	const rows: [string, string][] = [
		['Patient', `${patient.name} (UHID ${patient.uhid})`],
		['Age / sex', `${patient.age} / ${patient.sex}`],
		['Eye', test.eye],
		['Test date', test.testDate],
		['Technician', data.technicianUsername],
		['Device', data.deviceLabel]
	];
	doc.fontSize(10).fillColor(INK);
	for (let i = 0; i < rows.length; i++) {
		const [label, value] = rows[i];
		const x = i % 2 === 0 ? PAGE.margin : col2;
		const rowY = y + Math.floor(i / 2) * 16;
		doc.fillColor(MUTED).text(`${label}:`, x, rowY, { continued: true }).fillColor(INK).text(` ${value}`);
	}
	return y + Math.ceil(rows.length / 2) * 16 + 10;
}

function drawTierBadge(doc: PDFKit.PDFDocument, test: TestRecord, y: number): number {
	const color = TIER_COLORS[test.tier];
	doc.roundedRect(PAGE.margin, y, 90, 26, 4).fill(color);
	doc.fontSize(13).fillColor('#ffffff').text(test.tier, PAGE.margin, y + 6, { width: 90, align: 'center' });
	doc.fontSize(10).fillColor(INK).text(TIER_ACTION[test.tier], PAGE.margin + 100, y + 8);
	if (test.priority) doc.fillColor(TIER_COLORS.RED).text('Flagged priority (structure-function concordance)', PAGE.margin + 100, y + 22).fillColor(INK);
	return y + 40;
}

/** +x is temporal for OD, nasal for OS (see grid.ts eyeX); the labels track that. */
function nasalTemporalLabels(eye: TestRecord['eye']): { left: string; right: string } {
	return eye === 'OD' ? { left: 'Nasal', right: 'Temporal' } : { left: 'Temporal', right: 'Nasal' };
}

function drawPointSymbol(doc: PDFKit.PDFDocument, x: number, y: number, r: number, result: PointResultRow | undefined): void {
	if (!result || result.classification === 'untested') {
		doc.circle(x, y, r * 0.4).fillColor('#cccccc').fill();
		return;
	}
	const hollow = result.confidence === 'low';
	doc.fillColor(INK).strokeColor(INK).lineWidth(0.75);
	if (result.classification === 'normal') {
		hollow ? doc.circle(x, y, r).stroke() : doc.circle(x, y, r).fill();
	} else if (result.classification === 'absolute') {
		hollow ? doc.rect(x - r, y - r, 2 * r, 2 * r).stroke() : doc.rect(x - r, y - r, 2 * r, 2 * r).fill();
	} else {
		doc.dash(1.2, { space: 1.2 });
		if (hollow) {
			doc.circle(x, y, r).stroke();
		} else {
			doc.circle(x, y, r).fillOpacity(0.5).fill().fillOpacity(1);
			doc.circle(x, y, r).stroke();
		}
		doc.undash();
	}
}

function drawPointMap(doc: PDFKit.PDFDocument, data: ReportData, y: number): number {
	const { test } = data;
	const boxSize = 260;
	const centerX = PAGE.margin + boxSize / 2;
	const centerY = y + boxSize / 2;
	const scale = boxSize / 2 / 30; // 30 deg radius fits the box

	doc.rect(PAGE.margin, y, boxSize, boxSize).strokeColor('#dddddd').lineWidth(1).stroke();
	doc.fontSize(9).fillColor(MUTED);
	const labels = nasalTemporalLabels(test.eye);
	doc.text(labels.left, PAGE.margin, centerY - 5, { width: 20, align: 'left' });
	doc.text(labels.right, PAGE.margin + boxSize - 60, centerY - 5, { width: 60, align: 'right' });
	doc.text('Superior', PAGE.margin, y - 12, { width: boxSize, align: 'center' });
	doc.text('Inferior', PAGE.margin, y + boxSize + 2, { width: boxSize, align: 'center' });

	const points: EyePoint[] = gridForVariant(test.eye, test.gridVariant).filter((p) => !test.omittedPoints.includes(p.id));
	const resultById = new Map(data.pointResults.map((r) => [r.pointId, r]));
	const r = 4.5;
	for (const p of points) {
		const px = centerX + p.x * scale;
		const py = centerY - p.y * scale;
		drawPointSymbol(doc, px, py, r, resultById.get(p.id));
	}

	const bsx = centerX + test.blindSpotXy.x * scale;
	const bsy = centerY - test.blindSpotXy.y * scale;
	doc.strokeColor('#999999').lineWidth(1).ellipse(bsx, bsy, 9, 6).stroke();
	doc.fontSize(7).fillColor(MUTED).text('Blind spot', bsx - 15, bsy + 8, { width: 30, align: 'center' });

	const legendX = PAGE.margin + boxSize + 20;
	let legendY = y + 6;
	const legend: [string, PointResultRow['classification'], boolean][] = [
		['Normal', 'normal', false],
		['Relative defect', 'relative', false],
		['Absolute defect', 'absolute', false],
		['Low confidence (example: normal)', 'normal', true]
	];
	doc.fontSize(9).fillColor(INK);
	for (const [label, classification, low] of legend) {
		drawPointSymbol(doc, legendX + 6, legendY + 5, r, { testId: '', pointId: '', classification, confidence: low ? 'low' : 'normal', presentationsCount: 0 });
		doc.fillColor(INK).text(label, legendX + 20, legendY);
		legendY += 16;
	}

	return y + boxSize + 24;
}

function drawReliabilityTable(doc: PDFKit.PDFDocument, test: TestRecord, y: number): number {
	doc.fontSize(11).fillColor(INK).text('Reliability', PAGE.margin, y);
	y += 16;
	const rows: [string, number, number][] = [
		['Fixation losses', test.flCount, test.flTotal],
		['False positives', test.fpCount, test.fpTotal],
		['False negatives', test.fnCount, test.fnTotal]
	];
	doc.fontSize(9);
	for (const [label, count, total] of rows) {
		doc
			.fillColor(MUTED)
			.text(label, PAGE.margin, y, { width: 140, continued: true })
			.fillColor(INK)
			.text(`${count} / ${total}  (${pct(count, total)})`);
		y += 14;
	}
	doc.fillColor(test.reliable ? '#1e8449' : '#c0392b').text(test.reliable ? 'Reliable' : `Unreliable (${test.pauses} pause(s) taken)`, PAGE.margin, y);
	doc.fillColor(INK);
	return y + 20;
}

function drawTestInfo(doc: PDFKit.PDFDocument, data: ReportData, y: number): number {
	const { test, sessionCheck } = data;
	const left: [string, string][] = [
		['Anchor C_f', `${test.cF.toFixed(3)} (${test.anchorStatus}, ${test.anchorPresentations} presentations)`],
		['Grid', `${test.gridVariant}${test.omittedPoints.length ? ` — ${test.omittedPoints.length} point(s) omitted (off-screen)` : ''}`],
		['Range limited', test.rangeLimited ? 'Yes' : 'No'],
		['Gross field check', test.abortReason === 'demo_failed' ? (test.grossField ?? 'not run') : 'n/a (demonstration passed)'],
		['Blind spot', `${test.blindSpotStatus} at (${test.blindSpotXy.x.toFixed(1)}, ${test.blindSpotXy.y.toFixed(1)}) deg`]
	];
	const right: [string, string][] = [
		['Gamma 1 / 2 / used', `${sessionCheck.gamma1.toFixed(2)} / ${sessionCheck.gamma2.toFixed(2)} / ${sessionCheck.gammaUsed.toFixed(2)}`],
		['Dark steps', sessionCheck.darkStepsOk ? 'OK' : 'Failed'],
		['Fixation angle', sessionCheck.angleOk ? 'OK' : 'Not OK'],
		['Ambient light', sessionCheck.ambientOk ? 'OK' : 'Failed']
	];
	doc.fontSize(11).fillColor(INK).text('Test detail', PAGE.margin, y);
	doc.text('Device check', PAGE.margin + 280, y);
	y += 16;
	doc.fontSize(9);
	const col2 = PAGE.margin + 280;
	for (let i = 0; i < Math.max(left.length, right.length); i++) {
		const rowY = y + i * 14;
		if (left[i]) doc.fillColor(MUTED).text(`${left[i][0]}:`, PAGE.margin, rowY, { width: 110, continued: true }).fillColor(INK).text(` ${left[i][1]}`, { width: 260 - 110 });
		if (right[i]) doc.fillColor(MUTED).text(`${right[i][0]}:`, col2, rowY, { width: 110, continued: true }).fillColor(INK).text(` ${right[i][1]}`);
	}
	return y + Math.max(left.length, right.length) * 14 + 16;
}

function drawMetadata(doc: PDFKit.PDFDocument, test: TestRecord, y: number): number {
	doc.fontSize(8).fillColor(MUTED);
	const parts = [
		`config ${test.configVersion}`,
		`app ${test.appVersion}`,
		`duration ${Math.round(test.durationS)}s`,
		`fullscreen ${test.fullscreenStatus}`,
		`abort ${test.abortReason ?? 'none'}`
	];
	doc.text(parts.join('   ·   '), PAGE.margin, y);
	return y + 14;
}

function drawFooter(doc: PDFKit.PDFDocument): void {
	doc.fontSize(8).fillColor(MUTED).text('Screening tool for triage — not a diagnostic perimeter.', PAGE.margin, PAGE.height - PAGE.margin, {
		width: PAGE.width - 2 * PAGE.margin,
		align: 'center'
	});
}

export async function renderReportPdf(data: ReportData): Promise<Buffer> {
	const doc = new PDFDocument({ size: [PAGE.width, PAGE.height], margin: PAGE.margin, autoFirstPage: true, pdfVersion: '1.7' });
	const creationDate = new Date(data.test.completedAt ?? data.test.startedAt);
	doc.info.CreationDate = Number.isNaN(creationDate.getTime()) ? new Date(0) : creationDate;
	doc.info.Producer = 'browser-perimetry';
	doc.info.Author = data.site.name;
	doc.info.Title = `Perimetry report ${data.test.id}`;

	const chunks: Buffer[] = [];
	const done = new Promise<Buffer>((resolve, reject) => {
		doc.on('data', (c: Buffer) => chunks.push(c));
		doc.on('end', () => resolve(Buffer.concat(chunks)));
		doc.on('error', reject);
	});

	let y = drawHeader(doc, data);
	y = drawTierBadge(doc, data.test, y);
	y = drawPointMap(doc, data, y);
	y = drawReliabilityTable(doc, data.test, y);
	y = drawTestInfo(doc, data, y);
	drawMetadata(doc, data.test, y);
	drawFooter(doc);

	doc.end();
	return done;
}
