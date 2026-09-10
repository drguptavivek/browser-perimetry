/**
 * Structure-function concordance (protocol section 5): a RED/AMBER test is flagged as `priority`
 * when a supervisor-supplied fundus disc finding sits over a sector that contains a relative or
 * absolute point. `sector_map.json` is authored by another agent and may not exist yet, so it is
 * imported lazily and any failure (missing file, unexpected shape) degrades to "no concordance"
 * rather than breaking the route.
 */
import type { Tier } from '../psychophysics/types';
import type { PointResultRow } from '../domain';
import type { AppRepos } from '../db';

export interface SectorMap {
	version: string;
	sectors: Record<string, { pointIds: string[] }>;
}

function isSectorMap(v: unknown): v is SectorMap {
	if (typeof v !== 'object' || v === null) return false;
	const obj = v as Record<string, unknown>;
	if (typeof obj.version !== 'string' || typeof obj.sectors !== 'object' || obj.sectors === null) return false;
	return Object.values(obj.sectors as Record<string, unknown>).every(
		(s) => typeof s === 'object' && s !== null && Array.isArray((s as { pointIds?: unknown }).pointIds)
	);
}

// `import.meta.glob` (rather than a plain dynamic `import(...)`) tolerates the file not existing
// yet: a static dynamic import of a missing path fails the build, whereas a glob with zero matches
// just resolves to an empty object.
const sectorMapModules = import.meta.glob<{ default: unknown }>('../config/sector_map.json');

async function loadSectorMap(): Promise<SectorMap | null> {
	const loader = Object.values(sectorMapModules)[0];
	if (!loader) return null;
	try {
		const data = (await loader()).default;
		return isSectorMap(data) ? data : null;
	} catch {
		return null;
	}
}

/** Pure decision function, exported separately so it is testable without the lazy import. */
export function computeConcordance(tier: Tier, pointResults: readonly PointResultRow[], discSectors: readonly string[], sectorMap: SectorMap | null): boolean {
	if (tier !== 'RED' && tier !== 'AMBER') return false;
	if (!sectorMap || discSectors.length === 0) return false;
	const defective = new Set(
		pointResults.filter((p) => p.classification === 'relative' || p.classification === 'absolute').map((p) => p.pointId)
	);
	if (defective.size === 0) return false;
	return discSectors.some((name) => sectorMap.sectors[name]?.pointIds.some((id) => defective.has(id)) ?? false);
}

export async function assessConcordance(repos: AppRepos, testId: string, discSectors: readonly string[]): Promise<{ priority: boolean } | null> {
	const test = await repos.tests.byId(testId);
	if (!test) return null;
	const pointResults = await repos.tests.pointResultsForTestIds([testId]);
	const sectorMap = await loadSectorMap();
	const priority = computeConcordance(test.tier, pointResults, discSectors, sectorMap);
	await repos.tests.setPriority(testId, priority);
	return { priority };
}
