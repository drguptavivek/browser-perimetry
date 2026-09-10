/**
 * Structure-function concordance (protocol/prior-art: Garway-Heath 2000 disc-sector map).
 * Flags a test for supervisor priority when a field defect falls in a visual-field region whose
 * corresponding optic-disc sector has already been reported as abnormal (by OCT or disc photograph),
 * i.e. the functional and structural findings agree. This never changes the tier itself (`classification.ts`
 * is the sole source of RED/AMBER/GREEN/RETEST); it is a secondary flag surfaced alongside the result.
 * `sector_map.json` is versioned independently of `configVersion()` (docs/protocol.md section 6) because
 * it never affects point classification, clustering, or tier.
 */
import sectorMap from '../config/sector_map.json';
import { DEFAULT_CONFIG } from './config';
import type { PointClassification, PointResult, Tier } from './types';

export type DiscSector = keyof typeof sectorMap.sectors;

const DEFECTIVE: readonly PointClassification[] = ['relative', 'absolute'];

const pointToSector = new Map<string, DiscSector>();
for (const [sector, ids] of Object.entries(sectorMap.sectors)) {
	for (const id of ids as string[]) pointToSector.set(id, sector as DiscSector);
}

/** Disc sector(s) a 24-2 point id maps to under sector_map.json. At most one under the current map (a strict partition); empty for an unknown id. */
export function sectorsForPoint(pointId: string): DiscSector[] {
	const sector = pointToSector.get(pointId) ?? nearestMainSector(pointId);
	return sector ? [sector] : [];
}

/** Central supplement points (ids C..) are not in the sector map: use the sector of the nearest main-grid point. */
function nearestMainSector(pointId: string): DiscSector | undefined {
	const sup = DEFAULT_CONFIG.grid.central_supplement.points.find((p) => p.id === pointId);
	if (!sup) return undefined;
	let best: { d: number; id: string } | null = null;
	for (const q of DEFAULT_CONFIG.grid.points) {
		const d = Math.hypot(q.x - sup.x, q.y - sup.y);
		if (!best || d < best.d) best = { d, id: q.id };
	}
	return best ? pointToSector.get(best.id) : undefined;
}

export interface ConcordanceResult {
	/** True only when the tier is RED or AMBER and at least one relative/absolute point falls in a reported disc sector. */
	priority: boolean;
	/** Reported disc sectors (from `discSectors`) that contain at least one relative/absolute point, sorted. */
	concordantSectors: string[];
}

/**
 * discSectors: optic-disc sectors already reported abnormal for this eye (OCT RNFL / disc photo), by name
 * (see sector_map.json's `sectors` keys). Unrecognised names are ignored rather than throwing, since this
 * is a soft priority signal, not a scoring input.
 */
export function concordance(pointResults: readonly PointResult[], discSectors: readonly string[], tier: Tier): ConcordanceResult {
	const reported = new Set(discSectors);
	const concordant = new Set<string>();
	for (const r of pointResults) {
		if (!DEFECTIVE.includes(r.classification)) continue;
		for (const sector of sectorsForPoint(r.pointId)) {
			if (reported.has(sector)) concordant.add(sector);
		}
	}
	const concordantSectors = [...concordant].sort();
	const priority = (tier === 'RED' || tier === 'AMBER') && concordantSectors.length > 0;
	return { priority, concordantSectors };
}
