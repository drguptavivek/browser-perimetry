/**
 * Server-rendered patient report (`GET /api/reports/[id].pdf`). Deterministic: the PDF's
 * CreationDate is pinned to the test's own `completedAt` (falling back to `startedAt`), rather than
 * wall-clock "now", so re-rendering the same test produces byte-identical output.
 *
 * This is a suprathreshold screen: every point is known only as a bracket, never a threshold (see
 * `indices.ts`). The symbol map mirrors `PointMap.svelte`'s symbol set (open circle / half-filled
 * circle / filled square, dashed-and-unfilled for low confidence, grey for the two points next to
 * the blind spot) and a second map below spells the same brackets out as dB-equivalent numbers.
 */
import PDFDocument from 'pdfkit';
import { actionSentence, assessTestReliability, findClusters } from '../../psychophysics/classification';
import { blindSpotAdjacentIds, gridForResults, gridForVariant, isSupplementPoint } from '../../psychophysics/grid';
import { DEFAULT_CONFIG } from '../../psychophysics/config';
import { computeIndices, contrastToDb, type PointLevel } from '../../psychophysics/indices';
import { grossCheckPoints, screeningLevelsFromPresentations } from '../../psychophysics/indices';
import { interpretField } from '../../psychophysics/interpretation';
import type { BlindSpotStatus, Confidence, PointClassification } from '../../psychophysics/types';
import type { PatientRecord, PointResultRow, PresentationRow, SessionCheckRecord, SiteRecord, TestRecord } from '../../domain';

export interface ReportData {
	test: TestRecord;
	pointResults: PointResultRow[];
	/** Raw presentation rows: the screening levels on the numbers map come from what was actually shown. */
	presentations: PresentationRow[];
	patient: PatientRecord;
	site: SiteRecord;
	technicianUsername: string;
	deviceLabel: string;
	sessionCheck: SessionCheckRecord;
}

const PAGE = { width: 595.28, height: 841.89, margin: 40 };
const FOOTER_Y = PAGE.height - PAGE.margin - 12;
const BODY_BOTTOM = FOOTER_Y - 14;
const INK = '#111111';
const MUTED = '#555555';
const EXCLUDED_GREY = '#8a93a0';
const UNTESTED_GREY = '#bbbbbb';
const TIER_COLORS: Record<TestRecord['tier'], string> = { RED: '#c0392b', AMBER: '#d68910', GREEN: '#1e8449', RETEST: '#7f8c8d' };

// Symbol sizes in degrees; a map's `scale` (pt per degree) converts them to page points.
const R_NORMAL_DEG = 1.5;
const R_RELATIVE_DEG = 1.5;
const HALF_ABSOLUTE_DEG = 1.5;
const R_UNTESTED_DEG = 0.5;
const CROSS_ARM_DEG = 1.1;
const SUPPLEMENT_SCALE = 0.6;

function pct(n: number, d: number): string {
	return d > 0 ? `${Math.round((n / d) * 100)}%` : 'n/a';
}

/** Advances past a page break when `needed` more points would run past the footer margin. */
function ensureSpace(doc: PDFKit.PDFDocument, y: number, needed: number): number {
	if (y + needed > BODY_BOTTOM) {
		doc.addPage();
		return PAGE.margin;
	}
	return y;
}

function drawHeader(doc: PDFKit.PDFDocument, data: ReportData): number {
	const { test, patient, site } = data;
	let y = PAGE.margin;
	const custom = test.gridVariant.includes('central');
	doc.fontSize(16).fillColor(INK).text('24-2 Perimetry Screening Report', PAGE.margin, y);
	y += 22;
	if (custom) {
		doc.fontSize(9).fillColor(MUTED).text('With ten extra central points; not the manufacturer 24-2C pattern', PAGE.margin, y);
		y += 16;
	}
	doc.fontSize(9).fillColor(MUTED).text(`${site.name} (${site.code})`, PAGE.margin, y);
	y += 18;

	const columnGap = 18;
	const columnWidth = (PAGE.width - 2 * PAGE.margin - columnGap) / 2;
	const col2 = PAGE.margin + columnWidth + columnGap;
	const leftLabelWidth = 58;
	const rightLabelWidth = 68;
	const leftValueX = PAGE.margin + leftLabelWidth + 6;
	const rightValueX = col2 + rightLabelWidth + 6;
	const leftValueWidth = columnWidth - leftLabelWidth - 6;
	const rightValueWidth = columnWidth - rightLabelWidth - 6;
	const rows: [string, string][] = [
		['Patient', `${patient.name} (UHID ${patient.uhid})`],
		['Age / sex', `${patient.age} / ${patient.sex}`],
		['Eye', test.eye],
		['Test date', test.testDate],
		['Technician', data.technicianUsername],
		['Device', data.deviceLabel]
	];
	doc.fontSize(10).fillColor(INK);
	for (let i = 0; i < rows.length; i += 2) {
		const left = rows[i];
		const right = rows[i + 1];
		const leftLabel = `${left[0]}:`;
		const rightLabel = `${right[0]}:`;
		const leftHeight = Math.max(doc.heightOfString(leftLabel, { width: leftLabelWidth }), doc.heightOfString(left[1], { width: leftValueWidth }));
		const rightHeight = Math.max(doc.heightOfString(rightLabel, { width: rightLabelWidth }), doc.heightOfString(right[1], { width: rightValueWidth }));
		const rowHeight = Math.max(16, leftHeight, rightHeight);
		doc.fillColor(MUTED).text(leftLabel, PAGE.margin, y, { width: leftLabelWidth });
		doc.fillColor(INK).text(left[1], leftValueX, y, { width: leftValueWidth });
		doc.fillColor(MUTED).text(rightLabel, col2, y, { width: rightLabelWidth });
		doc.fillColor(INK).text(right[1], rightValueX, y, { width: rightValueWidth });
		y += rowHeight;
	}
	return y + 10;
}

function drawTierBadge(doc: PDFKit.PDFDocument, test: TestRecord, y: number): number {
	const color = TIER_COLORS[test.tier];
	doc.roundedRect(PAGE.margin, y, 90, 26, 4).fill(color);
	doc.fontSize(13).fillColor('#ffffff').text(test.tier, PAGE.margin, y + 6, { width: 90, align: 'center' });
	doc.fontSize(10).fillColor(INK).text(actionSentence(test.tier, test.abortReason, test.grossField, test.anchorStatus), PAGE.margin + 100, y + 8, { width: PAGE.width - 2 * PAGE.margin - 100 });
	if (test.priority) doc.fillColor(TIER_COLORS.RED).text('Flagged priority', PAGE.margin + 100, y + 22).fillColor(INK);
	y += 40;
	if ((test.abortReason === 'demo_failed' || test.abortReason === 'gross_recheck')) {
		doc
			.fontSize(9)
			.fillColor('#9a6700')
			.text(`${test.abortReason === 'gross_recheck' ? 'Linked gross recovery' : 'Demonstration not completed. Gross field check'}: ${test.grossField ?? 'not run'}.`, PAGE.margin, y, { width: PAGE.width - 2 * PAGE.margin });
		y += 24;
	}
	return y;
}

/** +x is temporal for OD, nasal for OS (see grid.ts eyeX); the labels track that. */
function nasalTemporalLabels(eye: TestRecord['eye']): { left: string; right: string } {
	return eye === 'OD' ? { left: 'N', right: 'T' } : { left: 'T', right: 'N' };
}

interface SymbolVm {
	classification: PointClassification;
	confidence: Confidence;
	supplement: boolean;
	excluded: boolean;
}

function symbolColor(vm: Pick<SymbolVm, 'classification' | 'excluded'>): string {
	if (vm.excluded) return EXCLUDED_GREY;
	if (vm.classification === 'untested') return UNTESTED_GREY;
	return INK;
}

/** One point's bracket, drawn at `(x, y)` with `scale` points-per-degree (see `PointMap.svelte`'s symbol set). */
function drawSymbol(doc: PDFKit.PDFDocument, x: number, y: number, scale: number, vm: SymbolVm): void {
	const s = scale * (vm.supplement ? SUPPLEMENT_SCALE : 1);
	const color = symbolColor(vm);
	doc.lineWidth(0.75);

	if (vm.classification === 'untested') {
		doc.circle(x, y, R_UNTESTED_DEG * s).fillColor(color).fill();
		return;
	}
	if (vm.classification === 'normal') {
		doc.strokeColor(color);
		if (vm.confidence === 'low') doc.dash(1.2, { space: 1 });
		doc.circle(x, y, R_NORMAL_DEG * s).stroke();
		if (vm.confidence === 'low') doc.undash();
		return;
	}
	const r = R_RELATIVE_DEG * s;
	if (vm.classification === 'relative') {
		if (vm.confidence === 'low') {
			doc.strokeColor(color).dash(1.2, { space: 1 }).circle(x, y, r).stroke();
			doc.undash();
		} else {
			doc.save();
			doc.rect(x - r, y - r, r, 2 * r).clip();
			doc.circle(x, y, r).fillColor(color).fill();
			doc.restore();
			doc.strokeColor(color).circle(x, y, r).stroke();
		}
		return;
	}
	// absolute
	const half = HALF_ABSOLUTE_DEG * s;
	if (vm.confidence === 'low') {
		doc.strokeColor(color).dash(1.2, { space: 1 }).rect(x - half, y - half, 2 * half, 2 * half).stroke();
		doc.undash();
	} else {
		doc.fillColor(color).rect(x - half, y - half, 2 * half, 2 * half).fill();
	}
}

function drawOmittedCross(doc: PDFKit.PDFDocument, x: number, y: number, scale: number, supplement: boolean): void {
	const arm = CROSS_ARM_DEG * scale * (supplement ? SUPPLEMENT_SCALE : 1);
	doc.strokeColor('#cccccc').lineWidth(0.5);
	doc.moveTo(x - arm, y - arm).lineTo(x + arm, y + arm).stroke();
	doc.moveTo(x - arm, y + arm).lineTo(x + arm, y - arm).stroke();
}

/** Faint horizontal/vertical meridians and 10/20 deg eccentricity rings, shared by both maps. */
function drawMapBackground(doc: PDFKit.PDFDocument, centerX: number, centerY: number, scale: number): void {
	doc.save();
	doc.strokeColor('#dddddd').lineWidth(0.5);
	doc.moveTo(centerX - 30 * scale, centerY).lineTo(centerX + 30 * scale, centerY).stroke();
	doc.moveTo(centerX, centerY - 29 * scale).lineTo(centerX, centerY + 29 * scale).stroke();
	doc.dash(1, { space: 1 });
	for (const ring of [10, 20]) doc.circle(centerX, centerY, ring * scale).stroke();
	doc.undash();
	doc.restore();
	doc.fontSize(6).fillColor('#999999');
	for (const ring of [10, 20]) {
		const rx = centerX + ring * scale * 0.7071;
		const ry = centerY - ring * scale * 0.7071;
		doc.text(`${ring}°`, rx - 6, ry - 6, { width: 12, align: 'center' });
	}
}

function drawBlindSpot(doc: PDFKit.PDFDocument, x: number, y: number, scale: number, status: BlindSpotStatus): void {
	const rx = 2.75 * scale;
	const ry = 3.75 * scale;
	doc.save();
	if (status === 'not_found') {
		doc.strokeColor('#9aa5b1').lineWidth(1).dash(1.5, { space: 1 }).ellipse(x, y, rx, ry).stroke();
		doc.undash();
	} else {
		doc.fillColor('#dbe1e8').ellipse(x, y, rx, ry).fill();
		doc.strokeColor('#9aa5b1').lineWidth(0.75).ellipse(x, y, rx, ry).stroke();
	}
	doc.restore();
	doc.fontSize(6).fillColor(MUTED).text('BS', x - 8, y - 3, { width: 16, align: 'center' });
}

/** Response codes at recorded device-relative contrast levels: S=seen, R=screen misses then maximum hit, M=maximum miss. Mirrors `PointMap.svelte`'s numbers mode exactly. */
function numberLabel(classification: PointClassification, level: PointLevel | undefined): string {
	if (classification === 'untested') return '·';
	const n = level ? Math.round(level.screeningDb) : 0;
	if (classification === 'normal') return `S${n}`;
	if (classification === 'relative') return `R${n}`;
	return 'M0';
}

function drawLegend(doc: PDFKit.PDFDocument, x: number, y: number, notCounted: boolean): number {
	let legendY = y + 6;
	const legendWidth = PAGE.width - PAGE.margin - x;
	const textX = x + 20;
	const detailGap = 4;
	const entries: [string, string, SymbolVm][] = [
		['Normal', 'Seen at screening level', { classification: 'normal', confidence: 'normal', supplement: false, excluded: false }],
		['Relative defect', 'Missed screening; seen at maximum', { classification: 'relative', confidence: 'normal', supplement: false, excluded: false }],
		['Absolute defect', 'Not seen at maximum', { classification: 'absolute', confidence: 'normal', supplement: false, excluded: false }],
		['Low confidence', 'dashed, unfilled (example: normal)', { classification: 'normal', confidence: 'low', supplement: false, excluded: false }]
	];
	for (const [label, detail, vm] of entries) {
		drawSymbol(doc, x + 6, legendY + 5, 3.5, vm);
		doc.fontSize(9);
		const labelWidth = doc.widthOfString(label);
		const detailWidth = Math.max(20, legendWidth - 20 - labelWidth - detailGap);
		const labelHeight = doc.heightOfString(label, { width: labelWidth });
		const detailHeight = doc.heightOfString(` — ${detail}`, { width: detailWidth });
		doc.fillColor(INK).text(label, textX, legendY, { width: labelWidth });
		doc.fillColor(MUTED).text(` — ${detail}`, textX + labelWidth + detailGap, legendY, { width: detailWidth });
		legendY += Math.max(12, labelHeight, detailHeight) + 6;
	}
	doc.fontSize(9);
	doc.save();
	doc.fillColor('#dbe1e8').circle(x + 6, legendY + 5, 5).fill();
	doc.strokeColor('#9aa5b1').lineWidth(0.75).circle(x + 6, legendY + 5, 5).stroke();
	doc.restore();
	const blindSpotLabel = 'Blind spot';
	const blindSpotHeight = doc.heightOfString(blindSpotLabel, { width: legendWidth - 20 });
	doc.fillColor(INK).text(blindSpotLabel, textX, legendY, { width: legendWidth - 20 });
	legendY += Math.max(12, blindSpotHeight);
	if (!notCounted) return legendY;
	legendY += 6;
	doc.fillColor(EXCLUDED_GREY).circle(x + 6, legendY + 5, 3.5).fill();
	const excludedHeight = doc.heightOfString('Not counted (next to the blind spot)', { width: legendWidth - 20 });
	doc.fillColor(INK).text('Not counted (next to the blind spot)', textX, legendY, { width: legendWidth - 20 });
	return legendY + Math.max(12, excludedHeight);
}

function drawPointMap(doc: PDFKit.PDFDocument, data: ReportData, y: number, levels: Map<string, PointLevel>): number {
	const { test } = data;
	const boxSize = 260;
	const centerX = PAGE.margin + boxSize / 2;
	const centerY = y + boxSize / 2;
	const scale = boxSize / 2 / 30; // 30 deg radius fits the box

	doc.rect(PAGE.margin, y, boxSize, boxSize).strokeColor('#dddddd').lineWidth(1).stroke();
	drawMapBackground(doc, centerX, centerY, scale);
	doc.fontSize(9).fillColor(MUTED);
	const labels = nasalTemporalLabels(test.eye);
	doc.text(labels.left, PAGE.margin, centerY - 5, { width: 20, align: 'left' });
	doc.text(labels.right, PAGE.margin + boxSize - 60, centerY - 5, { width: 60, align: 'right' });
	doc.text('Superior', PAGE.margin, y - 12, { width: boxSize, align: 'center' });
	doc.text('Inferior', PAGE.margin, y + boxSize + 2, { width: boxSize, align: 'center' });

	const excluded = new Set(blindSpotAdjacentIds());
	const points = gridForResults(test.eye, test.gridVariant, data.pointResults);
	const resultById = new Map(data.pointResults.map((r) => [r.pointId, r]));
	for (const p of points) {
		const px = centerX + p.x * scale;
		const py = centerY - p.y * scale;
		const supplement = isSupplementPoint(p.id);
		if (test.omittedPoints.includes(p.id)) {
			drawOmittedCross(doc, px, py, scale, supplement);
			continue;
		}
		const r = resultById.get(p.id);
		drawSymbol(doc, px, py, scale, {
			classification: r?.classification ?? 'untested',
			confidence: r?.confidence ?? 'normal',
			supplement,
			excluded: excluded.has(p.id)
		});
		void levels; // levels only matters for the numbers map; kept as a param for a uniform call site
	}

	const bsx = centerX + test.blindSpotXy.x * scale;
	const bsy = centerY - test.blindSpotXy.y * scale;
	drawBlindSpot(doc, bsx, bsy, scale, test.blindSpotStatus);

	// Gross field check (after a failed demonstration): large size-V marks over the untested grid.
	const gross = grossCheckPoints(data.presentations);
	const GROSS_BLUE = '#1f4e9c';
	for (const g of gross) {
		const gx = centerX + g.xDeg * scale;
		const gy = centerY - g.yDeg * scale;
		const r = 2.4 * scale;
		doc.save();
		if (g.status === 'missed') doc.rect(gx - r, gy - r, 2 * r, 2 * r).fillColor(GROSS_BLUE).fill();
		else if (g.status === 'partial') {
			doc.path(`M ${gx} ${gy - r} A ${r} ${r} 0 0 0 ${gx} ${gy + r} Z`).fillColor(GROSS_BLUE).fill();
			doc.circle(gx, gy, r).lineWidth(1.2).strokeColor(GROSS_BLUE).stroke();
		} else doc.circle(gx, gy, r).lineWidth(1.2).strokeColor(GROSS_BLUE).stroke();
		doc.restore();
	}

	const legendEnd = drawLegend(doc, PAGE.margin + boxSize + 20, y, points.some((p) => excluded.has(p.id)));
	let sideEnd = legendEnd;
	if (gross.length) {
		const seen = gross.filter((g) => g.status === 'seen').length;
		const sideX = PAGE.margin + boxSize + 20;
		const sideWidth = PAGE.width - PAGE.margin - sideX;
		const grossText = `Gross-only check (main test not run): ${seen} of ${gross.length} large spots seen. Circle = consistent hits; square = consistent misses; half-filled = unresolved.`;
		doc.fontSize(8).fillColor(GROSS_BLUE).text(grossText, sideX, legendEnd + 8, { width: sideWidth });
		sideEnd = legendEnd + 8 + doc.heightOfString(grossText, { width: sideWidth });
	}

	return Math.max(y + boxSize + 24, sideEnd + 8);
}

function drawNumbersMap(doc: PDFKit.PDFDocument, data: ReportData, y: number, levels: Map<string, PointLevel>): number {
	const { test } = data;
	doc
		.fontSize(11)
		.fillColor(INK)
		.text('Delivered levels: S=N seen; R=N missed on screening repeats but maximum seen; M0=maximum missed. N is device-relative contrast dB, not a measured threshold or SAP dB.', PAGE.margin, y, {
			width: PAGE.width - 2 * PAGE.margin
		});
	y = doc.y + 10;

	const boxSize = 260;
	const mapY = y;
	const centerX = PAGE.margin + boxSize / 2;
	const centerY = mapY + boxSize / 2;
	const scale = boxSize / 2 / 30;

	doc.rect(PAGE.margin, mapY, boxSize, boxSize).strokeColor('#dddddd').lineWidth(1).stroke();
	drawMapBackground(doc, centerX, centerY, scale);

	const excluded = new Set(blindSpotAdjacentIds());
	const points = gridForResults(test.eye, test.gridVariant, data.pointResults);
	const resultById = new Map(data.pointResults.map((r) => [r.pointId, r]));
	for (const p of points) {
		const px = centerX + p.x * scale;
		const py = centerY - p.y * scale;
		const supplement = isSupplementPoint(p.id);
		if (test.omittedPoints.includes(p.id)) {
			drawOmittedCross(doc, px, py, scale, supplement);
			continue;
		}
		const classification = resultById.get(p.id)?.classification ?? 'untested';
		const fontSize = supplement ? 5 : 7;
		doc
			.fontSize(fontSize)
			.font('Helvetica-Bold')
			.fillColor(excluded.has(p.id) ? EXCLUDED_GREY : INK)
			.text(numberLabel(classification, levels.get(p.id)), px - 9, py - fontSize / 2, { width: 18, align: 'center' });
	}
	doc.font('Helvetica');

	const bsx = centerX + test.blindSpotXy.x * scale;
	const bsy = centerY - test.blindSpotXy.y * scale;
	drawBlindSpot(doc, bsx, bsy, scale, test.blindSpotStatus);

	return mapY + boxSize + 24;
}

function drawWarningBox(doc: PDFKit.PDFDocument, text: string, y: number): number {
	const width = PAGE.width - 2 * PAGE.margin;
	doc.fontSize(9);
	const height = doc.heightOfString(text, { width: width - 16 }) + 12;
	doc.roundedRect(PAGE.margin, y, width, height, 4).fillColor('#fff4de').fill();
	doc.roundedRect(PAGE.margin, y, width, height, 4).strokeColor('#e8a400').lineWidth(1).stroke();
	doc.fillColor('#5a4200').text(text, PAGE.margin + 8, y + 6, { width: width - 16 });
	return y + height + 8;
}

/** The same content as `FieldSummary.svelte`: counts, clusters, the provisional unitless weighted defect score,
 * blind spot, reliability fractions, anchor, grid/omitted points, duration and config version. */
function drawFieldSummaryTable(doc: PDFKit.PDFDocument, data: ReportData, y: number, levels: Map<string, PointLevel>): number {
	const { test, pointResults } = data;
	const idx = computeIndices(pointResults, levels);
	const eyePoints = gridForVariant(test.eye, test.gridVariant);
	const clusters = findClusters(pointResults, eyePoints);
	const reliability = assessTestReliability(
		{ flCount: test.flCount, flTotal: test.flTotal, fpCount: test.fpCount, fpTotal: test.fpTotal, fnCount: test.fnCount, fnTotal: test.fnTotal },
		test.pauses,
		{ points: pointResults, anchorStatus: test.anchorStatus, abortReason: test.abortReason }
	);

	y = ensureSpace(doc, y, 30);
	doc.fontSize(12).fillColor(INK).text('Field summary', PAGE.margin, y);
	y += 18;

	if (test.blindSpotStatus === 'not_found' && test.abortReason !== 'demo_failed' && test.abortReason !== 'gross_recheck') {
		y = ensureSpace(doc, y, 40);
		y = drawWarningBox(
			doc,
			"Blind-spot probes were all seen: check the viewing distance (35 cm), the display ruler calibration, and fixation. Fixation-loss counts are not meaningful for this test.",
			y
		);
	}
	if (reliability.reasons.includes('fixation_losses')) {
		y = ensureSpace(doc, y, 30);
		y = drawWarningBox(doc, `Fixation losses exceed ${DEFAULT_CONFIG.protocol.reliability.fl_max_fraction * 100}% — the patient may not have maintained fixation; interpret peripheral results with caution.`, y);
	}
	if (test.rangeLimited) {
		y = ensureSpace(doc, y, 30);
		y = drawWarningBox(doc, "This device's maximum contrast limited testing at some points; treat peripheral results with caution.", y);
	}
	if (!reliability.reliable) {
		y = ensureSpace(doc, y, 30);
		y = drawWarningBox(doc, `This test is flagged unreliable — interpret the field result with caution. (${reliability.reasons.join(', ')})`, y);
	}

	const clustersText =
		clusters.length === 0 ? 'None' : clusters.map((c) => `${c.pointIds.length} point(s), ${c.hemifield} field`).join('; ');
	const anchorDb = contrastToDb(test.cF, test.cMaxDevice);
	const rows: [string, string][] = [
		['Normal', String(idx.normal)],
		['Relative defect', String(idx.relative)],
		['Absolute defect', String(idx.absolute)],
		['Untested', String(idx.untested)],
		['Clusters', clustersText],
		['Weighted defect score (provisional)', `${Math.abs(idx.deviationLowerBoundDb).toFixed(1)} — unitless research score, not SAP MD or a proven lower bound`],
		['Points at device ceiling', String(idx.clampedPoints)],
		['Blind spot', test.blindSpotStatus === 'mapped' ? `Mapped at (${test.blindSpotXy.x.toFixed(1)}°, ${test.blindSpotXy.y.toFixed(1)}°)` : 'Not found'],
		['Fixation losses', `${test.flCount}/${test.flTotal} (${pct(test.flCount, test.flTotal)})`],
		['False positives', `${test.fpCount}/${test.fpTotal} (${pct(test.fpCount, test.fpTotal)})`],
		['False negatives', `${test.fnCount}/${test.fnTotal} (${pct(test.fnCount, test.fnTotal)})`],
		['Reliable', (reliability.reliable ? 'Yes' : 'No') + (reliability.reasons.length ? ` (${reliability.reasons.join(', ')})` : '')],
		['Anchor (C_f)', test.anchorPresentations === 0 ? 'Not measured' : `${test.cF.toFixed(3)} (${anchorDb.toFixed(1)} dB) · ${test.anchorStatus}`],
		['Grid', test.gridVariant],
		['Validation', 'Provisional research protocol; levels and cutoffs require paired SAP validation'],
		['Display geometry', test.displayGeometry ? `${test.displayGeometry.displayLabel}; yaw ${test.displayGeometry.gazeYawDeg.toFixed(1)} deg; ${test.displayGeometry.pxPerMm.toFixed(3)} CSS px/mm` : 'Historical geometry not recorded'],
		['Gross recovery of', test.repeatOfTestId ?? 'n/a'],
		['Omitted points', test.omittedPoints.length ? test.omittedPoints.join(', ') : 'None'],
		['Duration', `${Math.round(test.durationS)}s`],
		['Config version', test.configVersion]
	];

	const labelWidth = 180;
	const valueX = PAGE.margin + labelWidth + 8;
	const valueWidth = PAGE.width - PAGE.margin - valueX;
	for (const [label, value] of rows) {
		doc.fontSize(9);
		const labelHeight = doc.heightOfString(label, { width: labelWidth });
		const valueHeight = doc.heightOfString(value, { width: valueWidth });
		const lineHeight = Math.max(12, labelHeight, valueHeight);
		y = ensureSpace(doc, y, lineHeight + 4);
		doc.fillColor(MUTED).text(label, PAGE.margin, y, { width: labelWidth });
		doc.fillColor(INK).text(value, valueX, y, { width: valueWidth });
		y += lineHeight + 4;
	}
	return y + 10;
}

function drawReliabilityTable(doc: PDFKit.PDFDocument, data: ReportData, y: number): number {
	const { test, pointResults } = data;
	const reliability = assessTestReliability(test, test.pauses, { points: pointResults, anchorStatus: test.anchorStatus, abortReason: test.abortReason });
	doc.fontSize(11).fillColor(INK).text('Reliability', PAGE.margin, y);
	y += 16;
	const rows: [string, number, number][] = [
		['Fixation losses', test.flCount, test.flTotal],
		['False positives', test.fpCount, test.fpTotal],
		['False negatives', test.fnCount, test.fnTotal]
	];
	doc.fontSize(9);
	const labelWidth = 140;
	const valueX = PAGE.margin + labelWidth + 8;
	const valueWidth = PAGE.width - PAGE.margin - valueX;
	for (const [label, count, total] of rows) {
		const value = `${count} / ${total}  (${pct(count, total)})`;
		const lineHeight = Math.max(12, doc.heightOfString(label, { width: labelWidth }), doc.heightOfString(value, { width: valueWidth }));
		doc.fillColor(MUTED).text(label, PAGE.margin, y, { width: labelWidth });
		doc.fillColor(INK).text(value, valueX, y, { width: valueWidth });
		y += lineHeight + 2;
	}
	const reliabilityText = reliability.reliable ? `Reliable${reliability.reasons.length ? ` (warning: ${reliability.reasons.join(', ')})` : ''}` : `Unreliable: ${reliability.reasons.join(', ')} (${test.pauses} pause(s))`;
	doc.fillColor(reliability.reliable ? '#1e8449' : '#c0392b').text(reliabilityText, PAGE.margin, y, { width: PAGE.width - 2 * PAGE.margin });
	doc.fillColor(INK);
	return y + Math.max(12, doc.heightOfString(reliabilityText, { width: PAGE.width - 2 * PAGE.margin })) + 12;
}

function drawTestInfo(doc: PDFKit.PDFDocument, data: ReportData, y: number): number {
	const { test, sessionCheck } = data;
	const left: [string, string][] = [
		['Gross field check', (test.abortReason === 'demo_failed' || test.abortReason === 'gross_recheck') ? (test.grossField ?? 'not run') : 'n/a (demonstration passed)']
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
	const leftLabelWidth = 110;
	const rightLabelWidth = 110;
	const leftValueWidth = col2 - PAGE.margin - 12 - leftLabelWidth;
	const rightValueX = col2 + rightLabelWidth + 8;
	const rightValueWidth = PAGE.width - PAGE.margin - rightValueX;
	for (let i = 0; i < Math.max(left.length, right.length); i++) {
		const leftLabel = left[i] ? `${left[i][0]}:` : '';
		const leftValue = left[i]?.[1] ?? '';
		const rightLabel = right[i] ? `${right[i][0]}:` : '';
		const rightValue = right[i]?.[1] ?? '';
		const leftHeight = left[i] ? Math.max(doc.heightOfString(leftLabel, { width: leftLabelWidth }), doc.heightOfString(leftValue, { width: leftValueWidth })) : 0;
		const rightHeight = right[i] ? Math.max(doc.heightOfString(rightLabel, { width: rightLabelWidth }), doc.heightOfString(rightValue, { width: rightValueWidth })) : 0;
		const rowHeight = Math.max(14, leftHeight, rightHeight);
		if (left[i]) {
			doc.fillColor(MUTED).text(leftLabel, PAGE.margin, y, { width: leftLabelWidth });
			doc.fillColor(INK).text(leftValue, PAGE.margin + leftLabelWidth + 8, y, { width: leftValueWidth });
		}
		if (right[i]) {
			doc.fillColor(MUTED).text(rightLabel, col2, y, { width: rightLabelWidth });
			doc.fillColor(INK).text(rightValue, rightValueX, y, { width: rightValueWidth });
		}
		y += rowHeight + 3;
	}
	return y + 12;
}

function drawMetadata(doc: PDFKit.PDFDocument, test: TestRecord, y: number): number {
	doc.fontSize(8).fillColor(MUTED);
	const parts = [`app ${test.appVersion}`, `fullscreen ${test.fullscreenStatus}`, `abort ${test.abortReason ?? 'none'}`];
	doc.text(parts.join('   ·   '), PAGE.margin, y);
	return y + 14;
}

function drawFooter(doc: PDFKit.PDFDocument): void {
	doc.fontSize(8).fillColor(MUTED).text('Screening tool for triage — not a diagnostic perimeter.', PAGE.margin, FOOTER_Y, {
		width: PAGE.width - 2 * PAGE.margin,
		align: 'center',
		lineBreak: false
	});
}

/** Per-point screening level, recomputed from `cF` + age + eccentricity (protocol 5.1) the same way the
 * runner planned it — the server report has no raw presentation rows to recover it from (see `indices.ts`
 * `screeningLevelsFromPresentations`, which the client-side report view uses instead). */
function buildLevels(data: ReportData): Map<string, PointLevel> {
	// Recovered from the recorded presentations, never recomputed under today's config or the patient's
	// current age, so the PDF matches the client report and stays true to the test as run.
	return screeningLevelsFromPresentations(data.presentations, data.test.cMaxDevice);
}

export async function renderReportPdf(data: ReportData): Promise<Buffer> {
	const doc = new PDFDocument({ size: [PAGE.width, PAGE.height], margin: PAGE.margin, autoFirstPage: true, bufferPages: true, pdfVersion: '1.7' });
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

	const levels = buildLevels(data);

	let y = drawHeader(doc, data);
	y = drawTierBadge(doc, data.test, y);
	y = drawPointMap(doc, data, y, levels);
	{
		const pts = gridForVariant(data.test.eye, data.test.gridVariant).filter((p) => !data.test.omittedPoints.includes(p.id));
		const text = interpretField({ eye: data.test.eye, points: pts, results: data.pointResults, clusters: findClusters(data.pointResults, pts), presentations: data.presentations, abortReason: data.test.abortReason, anchorStatus: data.test.anchorStatus }).summary;
		doc.fontSize(9.5).fillColor(INK).text(text, PAGE.margin, y, { width: PAGE.width - PAGE.margin * 2 });
		y = doc.y + 10;
	}
	y = ensureSpace(doc, y, 360);
	y = drawNumbersMap(doc, data, y, levels);
	y = drawFieldSummaryTable(doc, data, y, levels);
	y = ensureSpace(doc, y, 90);
	y = drawReliabilityTable(doc, data, y);
	y = ensureSpace(doc, y, 60);
	y = drawTestInfo(doc, data, y);
	y = ensureSpace(doc, y, 20);
	drawMetadata(doc, data.test, y);
	// Add margin text after body pagination. A pageAdded callback that itself flows text beyond the
	// bottom content margin can recursively create pages; it can also disturb the body's text cursor.
	const range = doc.bufferedPageRange();
	for (let page = range.start; page < range.start + range.count; page++) {
		doc.switchToPage(page);
		drawFooter(doc);
	}

	doc.end();
	return done;
}
