/**
 * Domain records shared by client (Dexie) and server (Drizzle). Plain TypeScript; engine-agnostic.
 * IDs are ULIDs (text). Timestamps are ISO-8601 UTC strings. JSON fields are typed here and stored as text.
 */
import type {
	AbortReason,
	AnchorStatus,
	BlindSpotStatus,
	ClassificationPass,
	Confidence,
	Eye,
	GridVariant,
	GrossFieldStatus,
	PointClassification,
	PresentationKind,
	ResponseSource,
	Tier
} from './psychophysics/types';

export type Role = 'technician' | 'supervisor' | 'admin';
export type Sex = 'male' | 'female' | 'other';
export type SyncStatus = 'pending' | 'synced' | 'conflict';
export type FullscreenStatus = 'fullscreen' | 'lost' | 'unavailable';
export type FixationTarget = 'standard' | 'large';

export interface SiteRecord {
	id: string;
	name: string;
	code: string;
}

export interface UserRecord {
	id: string;
	username: string;
	passwordHash: string | null;
	oidcSubject: string | null;
	role: Role;
	siteId: string;
	active: boolean;
	createdAt: string;
}

export interface DeviceRecord {
	id: string;
	siteId: string;
	label: string;
	diagonalIn: number;
	cssWidth: number;
	cssHeight: number;
	dpr: number;
	platform: string;
	userAgent: string;
	measuredRefreshHz: number | null;
	createdAt: string;
	lastSeen: string;
}

export interface PatientRecord {
	id: string;
	siteId: string;
	uhid: string;
	name: string;
	age: number;
	sex: Sex;
	createdAt: string;
	updatedAt: string;
}

export interface SessionCheckRecord {
	id: string;
	deviceId: string;
	/** Physical display calibration; absent on historical checks. */
	displayId?: string | null;
	technicianId: string;
	gamma1: number;
	gamma2: number;
	gammaUsed: number;
	/** 'measured' this session, or 'reused' from a previous passing check on the same device. */
	gammaSource: 'measured' | 'reused';
	darkStepsOk: boolean;
	angleOk: boolean;
	ambientOk: boolean;
	timestamp: string;
}

/** Immutable delivered geometry, independent of future display calibration changes. */
export interface TestGeometryRecord {
	projection: 'stationary-eye-ray-plane-v1';
	calibrationId: string;
	displayLabel: string;
	calibratedAt: string;
	referenceLengthMm: number;
	pxPerMm: number;
	cssWidth: number;
	cssHeight: number;
	dpr: number;
	boundsPx: { left: number; top: number; right: number; bottom: number };
	eyeProjectionPx: { x: number; y: number };
	fixationPx: { x: number; y: number };
	gazeYawDeg: number;
	grossDrawable: boolean;
}

export interface TestRecord {
	id: string;
	patientId: string;
	testDate: string; // ISO date (YYYY-MM-DD) as confirmed by the technician
	technicianId: string;
	deviceId: string;
	sessionCheckId: string;
	eye: Eye;
	nearCorrection: boolean;
	fixationTarget: FixationTarget;
	gridVariant: GridVariant;
	omittedPoints: string[];
	displayGeometry?: TestGeometryRecord | null;
	/** One explicit gross recovery attempt linked to the original same-eye test. */
	repeatOfTestId?: string | null;
	viewingDistanceMm: number;
	backgroundFraction: number;
	cMaxDevice: number;
	cF: number;
	anchorStatus: AnchorStatus;
	anchorPresentations: number;
	blindSpotXy: { x: number; y: number };
	blindSpotStatus: BlindSpotStatus;
	reliable: boolean;
	flCount: number;
	flTotal: number;
	fpCount: number;
	fpTotal: number;
	fnCount: number;
	fnTotal: number;
	pauses: number;
	abortReason: AbortReason | null;
	/** Outcome of the gross field check, present only when the demonstration failed. */
	grossField: GrossFieldStatus | null;
	rangeLimited: boolean;
	fullscreenStatus: FullscreenStatus;
	tier: Tier;
	priority: boolean;
	durationS: number;
	appVersion: string;
	configVersion: string;
	syncStatus: SyncStatus;
	startedAt: string;
	completedAt: string | null;
}

export interface PresentationRow {
	testId: string;
	seq: number;
	kind: PresentationKind;
	pointId: string | null;
	xDeg: number;
	yDeg: number;
	xPx: number | null;
	yPx: number | null;
	contrast: number | null;
	/** Stimulus diameter in degrees (0.43 size III; 1.72 size V-equivalent in the gross check). */
	stimulusDiameterDeg: number;
	/** Response window from onset, ms. */
	windowMs: number;
	rgbRendered: [number, number, number] | null;
	onsetMs: number;
	offsetMs: number;
	framesShown: number;
	frameIntervalMsMean: number;
	frameIntervalMsMax: number;
	responseMs: number | null;
	responseSource: ResponseSource | null;
	isiMs: number;
	passNumber: number;
	classificationPass: ClassificationPass;
}

export interface PointResultRow {
	testId: string;
	pointId: string;
	classification: PointClassification;
	confidence: Confidence;
	presentationsCount: number;
}

export interface SpuriousResponseRow {
	testId: string;
	timestampMs: number;
	responseSource: ResponseSource;
}

export interface SyncLogRow {
	id: string;
	deviceId: string;
	entity: 'patient' | 'device' | 'session_check' | 'test';
	entityId: string;
	pushedAt: string;
	serverReceivedAt: string;
	conflict: boolean;
}

/** A complete test as produced by the client and pushed verbatim to the server. */
export interface TestBundle {
	test: TestRecord;
	presentations: PresentationRow[];
	pointResults: PointResultRow[];
	spurious: SpuriousResponseRow[];
}

/** Client -> server push payload. Idempotent on entity ids. */
export interface SyncPushRequest {
	deviceId: string;
	clientTimeUtc: string; // used to compute the client clock offset
	patients: PatientRecord[];
	sessionChecks: SessionCheckRecord[];
	tests: TestBundle[];
}

export interface SyncEntityOutcome {
	entity: SyncLogRow['entity'];
	entityId: string;
	conflict: boolean;
	status: 'accepted' | 'retry' | 'conflict';
	message?: string;
	/** Canonical patient ID after a same-site UHID collision. */
	serverId?: string;
}

export interface SyncPushResponse {
	serverTimeUtc: string;
	clockOffsetMs: number;
	accepted: SyncEntityOutcome[];
	/** Users whose cached credentials must be dropped on this device. */
	revokedUserIds: string[];
	/** Current approved config versions the client should adopt. */
	configVersion: string;
}
