/**
 * Core of `POST /api/reprocess` (supervisor-only): re-runs `computeResult` over a test's raw
 * presentations under a (possibly different) config version. The original `test` and
 * `point_result` rows are never touched — every run is appended to `reprocessed_result` — so this
 * is safe to call repeatedly, including with the test's own original config, as a consistency check.
 */
import { ulid } from 'ulid';
import { computeResult } from '../psychophysics/classification';
import type { ClassificationContext } from '../psychophysics/classification';
import { gridForResults } from '../psychophysics/grid';
import type { ConfigBundle } from '../psychophysics/config';
import { configVersion } from '../psychophysics/config';
import type { PresentationRecord } from '../psychophysics/types';
import type { PointResultRow, PresentationRow } from '../domain';
import type { AppRepos } from '../db';

/** Preserve recorded stimulus size and response timing when rescoring outcomes. */
function toPresentationRecord(p: PresentationRow): PresentationRecord {
	return {
		seq: p.seq,
		kind: p.kind,
		pointId: p.pointId,
		xDeg: p.xDeg,
		yDeg: p.yDeg,
		contrast: p.contrast,
		sizeDeg: p.stimulusDiameterDeg,
		windowMs: p.windowMs,
		isiMs: p.isiMs,
		passNumber: p.passNumber,
		classificationPass: p.classificationPass,
		onsetMs: p.onsetMs,
		offsetMs: p.offsetMs,
		framesShown: p.framesShown,
		frameIntervalMeanMs: p.frameIntervalMsMean,
		frameIntervalMaxMs: p.frameIntervalMsMax,
		responseMs: p.responseMs,
		responseSource: p.responseSource,
		xPx: p.xPx,
		yPx: p.yPx,
		rgbRendered: p.rgbRendered
	};
}

function pointResultsChanged(original: readonly PointResultRow[], next: readonly PointResultRow[]): boolean {
	if (original.length !== next.length) return true;
	const byId = new Map(original.map((r) => [r.pointId, r]));
	return next.some((r) => {
		const prev = byId.get(r.pointId);
		return !prev || prev.classification !== r.classification || prev.confidence !== r.confidence;
	});
}

export interface ReprocessResultItem {
	testId: string;
	tier: string;
	reliable: boolean;
	pointResults: PointResultRow[];
	changed: boolean;
}

export async function reprocessTests(repos: AppRepos, testIds: readonly string[], config: ConfigBundle): Promise<ReprocessResultItem[]> {
	const version = configVersion(config);
	const results: ReprocessResultItem[] = [];

	for (const testId of testIds) {
		const bundle = await repos.tests.bundle(testId);
		if (!bundle) continue;
		const { test, presentations } = bundle;

		const sessionCheck = await repos.sessionChecks.byId(test.sessionCheckId);
		const points = gridForResults(test.eye, test.gridVariant, bundle.pointResults, config.grid).filter((p) => !test.omittedPoints.includes(p.id));

		const ctx: ClassificationContext = {
			points,
			angleOk: sessionCheck?.angleOk ?? true,
			blindSpotStatus: test.blindSpotStatus,
			pauses: test.pauses,
			abortReason: test.abortReason,
			anchorStatus: test.anchorStatus,
			cfg: config
		};

		const computed = computeResult(
			presentations.map((p) => toPresentationRecord(p)),
			ctx
		);
		const pointResults: PointResultRow[] = computed.points.map((p) => ({ testId, ...p }));
		const changed = computed.tier !== test.tier || pointResultsChanged(bundle.pointResults, pointResults);

		await repos.tests.saveReprocessed({
			id: ulid(),
			testId,
			configVersion: version,
			tier: computed.tier,
			reliable: computed.reliability.reliable,
			pointResults,
			createdAt: new Date().toISOString()
		});

		results.push({ testId, tier: computed.tier, reliable: computed.reliability.reliable, pointResults, changed });
	}

	return results;
}
