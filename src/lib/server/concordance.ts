/**
 * Server wrapper around the psychophysics engine's structure-function concordance decision
 * (`concordance()` in src/lib/psychophysics/concordance.ts, which owns the sector map and the
 * RED/AMBER + reported-sector-overlap rule). This module only does the DB side: load a test's
 * point results, call the engine, persist the resulting `priority` flag. `POST /api/tests/[id]/concordance`
 * is the only thing that writes here; everything else is a read.
 */
import { concordance } from '../psychophysics/concordance';
import type { ConcordanceResult } from '../psychophysics/concordance';
import type { PointResult } from '../psychophysics/types';
import type { AppRepos } from '../db';

export async function assessConcordance(repos: AppRepos, testId: string, discSectors: readonly string[]): Promise<ConcordanceResult | null> {
	const test = await repos.tests.byId(testId);
	if (!test) return null;

	const pointResults = await repos.tests.pointResultsForTestIds([testId]);
	const enginePoints: PointResult[] = pointResults.map((p) => ({
		pointId: p.pointId,
		classification: p.classification,
		confidence: p.confidence,
		presentationsCount: p.presentationsCount
	}));

	const result = concordance(enginePoints, discSectors, test.tier);
	await repos.tests.setPriority(testId, result.priority);
	return result;
}
