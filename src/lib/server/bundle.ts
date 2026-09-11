/**
 * Builds a `TestBundle` from a finished `TestRunner` plus the session metadata the runner itself
 * doesn't know about (who ran it, on what device, for which patient). The real client builds its
 * own bundles from the canvas presenter; this helper exists for the simulation harness (tests,
 * seeding) so both paths produce the exact same shape the sync/insert path expects.
 */
import { ulid } from 'ulid';
import type { TestRunner } from '../psychophysics/runner';
import { BACKGROUND_FRACTION, C_MAX_DEVICE, VIEWING_DISTANCE_MM } from '../psychophysics/config';
import type { FixationTarget, FullscreenStatus, PointResultRow, PresentationRow, SpuriousResponseRow, SyncStatus, TestBundle, TestRecord } from '../domain';

export interface BundleMeta {
	id?: string;
	patientId: string;
	technicianId: string;
	deviceId: string;
	sessionCheckId: string;
	/** YYYY-MM-DD, as confirmed by the technician (may differ from `startedAt`'s calendar date). */
	testDate: string;
	nearCorrection: boolean;
	fixationTarget: FixationTarget;
	viewingDistanceMm?: number;
	backgroundFraction?: number;
	cMaxDevice?: number;
	fullscreenStatus: FullscreenStatus;
	appVersion: string;
	startedAt: string;
	completedAt?: string;
	durationS: number;
	displayGeometry?: TestRecord['displayGeometry'];
	syncStatus?: SyncStatus;
}

export function bundleFromRun(runner: TestRunner, meta: BundleMeta): TestBundle {
	const result = runner.result();
	const testId = meta.id ?? ulid();

	const test: TestRecord = {
		id: testId,
		patientId: meta.patientId,
		testDate: meta.testDate,
		technicianId: meta.technicianId,
		deviceId: meta.deviceId,
		sessionCheckId: meta.sessionCheckId,
		eye: result.eye,
		nearCorrection: meta.nearCorrection,
		fixationTarget: meta.fixationTarget,
		gridVariant: result.gridVariant,
		omittedPoints: [...result.omittedPoints],
		displayGeometry: meta.displayGeometry ?? null,
		viewingDistanceMm: meta.viewingDistanceMm ?? VIEWING_DISTANCE_MM,
		backgroundFraction: meta.backgroundFraction ?? BACKGROUND_FRACTION,
		cMaxDevice: meta.cMaxDevice ?? C_MAX_DEVICE,
		cF: result.cF,
		anchorStatus: result.anchorStatus,
		anchorPresentations: result.anchorPresentations,
		blindSpotXy: result.blindSpotXY,
		blindSpotStatus: result.blindSpotStatus,
		reliable: result.reliability.reliable,
		flCount: result.reliability.flCount,
		flTotal: result.reliability.flTotal,
		fpCount: result.reliability.fpCount,
		fpTotal: result.reliability.fpTotal,
		fnCount: result.reliability.fnCount,
		fnTotal: result.reliability.fnTotal,
		pauses: result.reliability.pauses,
		abortReason: result.abortReason,
		grossField: result.grossField,
		rangeLimited: result.rangeLimited,
		fullscreenStatus: meta.fullscreenStatus,
		tier: result.tier,
		priority: false,
		durationS: meta.durationS,
		appVersion: meta.appVersion,
		configVersion: result.configVersion,
		syncStatus: meta.syncStatus ?? 'synced',
		startedAt: meta.startedAt,
		completedAt: meta.completedAt ?? new Date().toISOString()
	};

	const presentations: PresentationRow[] = runner.presentations.map((p) => ({
		testId,
		seq: p.seq,
		kind: p.kind,
		pointId: p.pointId,
		xDeg: p.xDeg,
		yDeg: p.yDeg,
		xPx: p.xPx,
		yPx: p.yPx,
		contrast: p.contrast,
		rgbRendered: p.rgbRendered,
		onsetMs: p.onsetMs,
		offsetMs: p.offsetMs,
		framesShown: p.framesShown,
		frameIntervalMsMean: p.frameIntervalMeanMs,
		frameIntervalMsMax: p.frameIntervalMaxMs,
		stimulusDiameterDeg: p.sizeDeg,
		windowMs: p.windowMs,
		responseMs: p.responseMs,
		responseSource: p.responseSource,
		isiMs: p.isiMs,
		passNumber: p.passNumber,
		classificationPass: p.classificationPass
	}));

	const pointResults: PointResultRow[] = result.points.map((p) => ({
		testId,
		pointId: p.pointId,
		classification: p.classification,
		confidence: p.confidence,
		presentationsCount: p.presentationsCount
	}));

	const spurious: SpuriousResponseRow[] = runner.spurious.map((s) => ({
		testId,
		timestampMs: s.timestampMs,
		responseSource: s.responseSource
	}));

	return { test, presentations, pointResults, spurious };
}
