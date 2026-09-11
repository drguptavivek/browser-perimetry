/**
 * Field indices for a suprathreshold screen. Nothing here pretends to be a threshold: every point is known
 * only as a bracket (seen at its screening level; seen only at C_max; not seen at C_max), and the summary
 * index is a provisional unitless heuristic, not a proven bound on loss or an HFA mean deviation.
 */
import { DEFAULT_CONFIG, type ConfigBundle } from './config';
import { blindSpotAdjacentIds } from './grid';
import type { PointResult, PresentationRecord } from './types';

export interface PointLevel {
	pointId: string;
	/** Weber contrast used for this point's screening presentations. */
	screeningContrast: number;
	/** 10*log10(C_max / C_screen), retained as a dB-equivalent display quantity for compatibility. */
	screeningDb: number;
	/** Legacy dB-equivalent range quantity; it is not a measured threshold range. */
	rangeDb: number;
}

export function contrastToDb(contrast: number, cMax: number = DEFAULT_CONFIG.protocol.c_max_device): number {
	return 10 * Math.log10(cMax / contrast);
}

/** Screening level per point, recovered from the raw presentation rows (first screening presentation of each point). */
export function screeningLevelsFromPresentations(
	presentations: readonly Pick<PresentationRecord, 'kind' | 'pointId' | 'contrast' | 'classificationPass'>[],
	cMax: number = DEFAULT_CONFIG.protocol.c_max_device
): Map<string, PointLevel> {
	const out = new Map<string, PointLevel>();
	for (const p of presentations) {
		if (p.kind !== 'stimulus' || !p.pointId || p.contrast === null) continue;
		if (p.classificationPass === 'cmax' || out.has(p.pointId)) continue;
		const db = contrastToDb(p.contrast, cMax);
		out.set(p.pointId, { pointId: p.pointId, screeningContrast: p.contrast, screeningDb: db, rangeDb: db });
	}
	return out;
}

export interface FieldIndices {
	normal: number;
	relative: number;
	absolute: number;
	untested: number;
	/**
	 * Deprecated legacy weighted defect score. It is a unitless screening heuristic, not SAP MD, a measured
	 * threshold, or a validated lower bound. Kept for compatibility while ROC analysis is developed.
	 */
	deviationLowerBoundDb: number;
	/** Alias for the legacy heuristic, explicitly named for provisional ROC/report display. */
	weightedDefectScore: number;
	/** Points whose screening level was already the device maximum. */
	clampedPoints: number;
}

export function computeIndices(
	points: readonly Pick<PointResult, 'pointId' | 'classification'>[],
	levels: Map<string, PointLevel>,
	marginDb: number = DEFAULT_CONFIG.protocol.screening.margin_log * 10,
	cfg: ConfigBundle = DEFAULT_CONFIG
): FieldIndices {
	const excluded = new Set(blindSpotAdjacentIds(cfg.grid));
	const idx: FieldIndices = { normal: 0, relative: 0, absolute: 0, untested: 0, deviationLowerBoundDb: 0, weightedDefectScore: 0, clampedPoints: 0 };
	let lossSum = 0;
	let tested = 0;
	for (const p of points) {
		if (excluded.has(p.pointId)) continue;
		const level = levels.get(p.pointId);
		if (level && level.screeningDb <= 1e-9) idx.clampedPoints++;
		switch (p.classification) {
			case 'normal':
				idx.normal++;
				tested++;
				break;
			case 'relative':
				idx.relative++;
				tested++;
				lossSum += marginDb;
				break;
			case 'absolute':
				idx.absolute++;
				tested++;
				lossSum += marginDb + (level?.rangeDb ?? 0);
				break;
			default:
				idx.untested++;
		}
	}
	idx.deviationLowerBoundDb = tested && lossSum > 0 ? -Math.round((lossSum / tested) * 10) / 10 : 0;
	idx.weightedDefectScore = idx.deviationLowerBoundDb;
	return idx;
}

export interface GrossCheckPoint {
	pointId: string;
	xDeg: number;
	yDeg: number;
	shown: number;
	hits: number;
	/** Complete consistent hits / complete consistent misses / mixed or incomplete evidence. */
	status: 'seen' | 'missed' | 'partial';
}

/** Per-point outcome of the gross field check (runs only after a failed demonstration); empty when it did not run. */
export function grossCheckPoints(presentations: readonly Pick<PresentationRecord, 'kind' | 'pointId' | 'xDeg' | 'yDeg' | 'responseMs'>[], cfg: ConfigBundle = DEFAULT_CONFIG): GrossCheckPoint[] {
	const byId = new Map<string, GrossCheckPoint>();
	for (const p of presentations) {
		if (p.kind !== 'gross_check' || !p.pointId) continue;
		const cur = byId.get(p.pointId) ?? { pointId: p.pointId, xDeg: p.xDeg, yDeg: p.yDeg, shown: 0, hits: 0, status: 'missed' as const };
		cur.shown++;
		if (p.responseMs !== null) cur.hits++;
		byId.set(p.pointId, cur);
	}
	return [...byId.values()].map((g) => ({ ...g, status: g.shown !== cfg.protocol.gross_field.presentations_per_point ? 'partial' : g.hits === g.shown ? 'seen' : g.hits === 0 ? 'missed' : 'partial' }));
}
