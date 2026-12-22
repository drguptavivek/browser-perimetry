/**
 * Runtime validators for everything that arrives over the network (sync pushes, reprocess
 * requests, user/site-config bodies). Nothing in this file trusts its input's shape or enum
 * values — every route handler must run request bodies through here before they touch a repo or
 * the classification engine. There is no schema library in this project's dependency set, so these
 * are small hand-written type guards composed with a couple of generic combinators.
 */
import type {
	AbortReason,
	AnchorStatus,
	BlindSpotStatus,
	ClassificationPass,
	Confidence,
	Eye,
	GridVariant,
	PointClassification,
	PresentationKind,
	ResponseSource,
	Tier
} from '../psychophysics/types';
import { DEFAULT_CONFIG, type ConfigBundle } from '../psychophysics/config';
import type {
	FixationTarget,
	FullscreenStatus,
	PatientRecord,
	PointResultRow,
	PresentationRow,
	Sex,
	SessionCheckRecord,
	SpuriousResponseRow,
	SyncPushRequest,
	SyncStatus,
	TestBundle,
	TestRecord
} from '../domain';

type Guard<T> = (v: unknown) => v is T;

export const isString: Guard<string> = (v): v is string => typeof v === 'string';
export const isNonEmptyString: Guard<string> = (v): v is string => typeof v === 'string' && v.length > 0;
export const isFiniteNumber: Guard<number> = (v): v is number => typeof v === 'number' && Number.isFinite(v);
export const isBoolean: Guard<boolean> = (v): v is boolean => typeof v === 'boolean';
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function isOneOf<T extends string>(values: readonly T[]): Guard<T> {
	return (v): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);
}

export function nullable<T>(g: Guard<T>): Guard<T | null> {
	return (v): v is T | null => v === null || g(v);
}

export function optional<T>(g: Guard<T>): Guard<T | undefined> {
	return (v): v is T | undefined => v === undefined || g(v);
}

export function arrayOf<T>(g: Guard<T>, maxLength = 100_000): Guard<T[]> {
	return (v): v is T[] => Array.isArray(v) && v.length <= maxLength && v.every(g);
}

export function tupleOfNumbers(len: number): Guard<number[]> {
	return (v): v is number[] => Array.isArray(v) && v.length === len && v.every((x) => isFiniteNumber(x));
}

export function shape<T>(spec: { [K in keyof T]: Guard<T[K]> }): Guard<T> {
	return (v): v is T => {
		if (!isObject(v)) return false;
		for (const key of Object.keys(spec)) {
			if (!(spec as Record<string, Guard<unknown>>)[key](v[key])) return false;
		}
		return true;
	};
}

const isXY: Guard<{ x: number; y: number }> = shape({ x: isFiniteNumber, y: isFiniteNumber });

const EYES: readonly Eye[] = ['OD', 'OS'];
const SEXES: readonly Sex[] = ['male', 'female', 'other'];
const SYNC_STATUSES: readonly SyncStatus[] = ['pending', 'synced', 'conflict'];
const FULLSCREEN_STATUSES: readonly FullscreenStatus[] = ['fullscreen', 'lost', 'unavailable'];
const FIXATION_TARGETS: readonly FixationTarget[] = ['standard', 'large'];
const PRESENTATION_KINDS: readonly PresentationKind[] = [
	'demo',
	'anchor',
	'blindspot',
	'stimulus',
	'fixation_check',
	'fp_catch',
	'fn_check',
	'gross_check',
	'pause',
	'resume',
	'instruction_replay'
];
const CLASSIFICATION_PASSES: readonly Exclude<ClassificationPass, null>[] = ['screen1', 'screen2', 'screen3', 'cmax'];
const RESPONSE_SOURCES: readonly ResponseSource[] = ['key', 'pointer', 'touch', 'simulated'];
const POINT_CLASSIFICATIONS: readonly PointClassification[] = ['normal', 'relative', 'absolute', 'untested'];
const CONFIDENCES: readonly Confidence[] = ['normal', 'low'];
const TIERS: readonly Tier[] = ['RED', 'AMBER', 'GREEN', 'RETEST'];
const ANCHOR_STATUSES: readonly AnchorStatus[] = ['ok', 'high', 'unreliable', 'floor'];
const BLIND_SPOT_STATUSES: readonly BlindSpotStatus[] = ['mapped', 'not_found'];
const GRID_VARIANTS: readonly GridVariant[] = ['24-2', '24-2-reduced', '24-2-custom-central', '24-2-custom-central-reduced'];
const ABORT_REASONS: readonly AbortReason[] = ['demo_failed', 'operator', 'fullscreen_lost', 'geometry_changed', 'gross_recheck', 'error'];

const PATIENT_SPEC = {
	id: isNonEmptyString,
	siteId: isNonEmptyString,
	uhid: isNonEmptyString,
	name: isNonEmptyString,
	age: isFiniteNumber,
	sex: isOneOf(SEXES),
	createdAt: isNonEmptyString,
	updatedAt: isNonEmptyString
};
export const isPatientRecord: Guard<PatientRecord> = shape<PatientRecord>(PATIENT_SPEC);

const SESSION_CHECK_SPEC = {
	id: isNonEmptyString,
	deviceId: isNonEmptyString,
	displayId: optional(nullable(isNonEmptyString)),
	technicianId: isNonEmptyString,
	gamma1: isFiniteNumber,
	gamma2: isFiniteNumber,
	gammaUsed: isFiniteNumber,
	gammaSource: isOneOf(['measured', 'reused'] as const),
	darkStepsOk: isBoolean,
	angleOk: isBoolean,
	ambientOk: isBoolean,
	timestamp: isNonEmptyString
};
export const isSessionCheckRecord: Guard<SessionCheckRecord> = shape<SessionCheckRecord>(SESSION_CHECK_SPEC);

const positive: Guard<number> = (v): v is number => isFiniteNumber(v) && v > 0;
const geometryShape = shape<NonNullable<TestRecord['displayGeometry']>>({
	projection: isOneOf(['stationary-eye-ray-plane-v1']),
	calibrationId: isNonEmptyString,
	displayLabel: isNonEmptyString,
	calibratedAt: isNonEmptyString,
	// The record's own reference length, not today's constant: geometry is immutable once delivered.
	referenceLengthMm: positive,
	pxPerMm: positive,
	cssWidth: positive,
	cssHeight: positive,
	dpr: positive,
	boundsPx: shape({ left: isFiniteNumber, top: isFiniteNumber, right: isFiniteNumber, bottom: isFiniteNumber }),
	eyeProjectionPx: isXY,
	fixationPx: isXY,
	gazeYawDeg: isFiniteNumber,
	grossDrawable: isBoolean
});
const isTestGeometry: Guard<NonNullable<TestRecord['displayGeometry']>> = (v): v is NonNullable<TestRecord['displayGeometry']> => {
	if (!geometryShape(v)) return false;
	const b = v.boundsPx;
	return b.left >= 0 && b.top >= 0 && b.right > b.left && b.bottom > b.top && b.right <= v.cssWidth && b.bottom <= v.cssHeight && Math.abs(v.gazeYawDeg) < 90 &&
		[v.eyeProjectionPx, v.fixationPx].every((p) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom);
};

const TEST_SPEC = {
	id: isNonEmptyString,
	patientId: isNonEmptyString,
	testDate: isNonEmptyString,
	technicianId: isNonEmptyString,
	deviceId: isNonEmptyString,
	sessionCheckId: isNonEmptyString,
	eye: isOneOf(EYES),
	nearCorrection: isBoolean,
	fixationTarget: isOneOf(FIXATION_TARGETS),
	gridVariant: isOneOf(GRID_VARIANTS),
	omittedPoints: arrayOf(isString, 200),
	displayGeometry: optional(nullable(isTestGeometry)),
	repeatOfTestId: optional(nullable(isNonEmptyString)),
	viewingDistanceMm: isFiniteNumber,
	backgroundFraction: isFiniteNumber,
	cMaxDevice: isFiniteNumber,
	cF: isFiniteNumber,
	anchorStatus: isOneOf(ANCHOR_STATUSES),
	anchorPresentations: isFiniteNumber,
	blindSpotXy: isXY,
	blindSpotStatus: isOneOf(BLIND_SPOT_STATUSES),
	reliable: isBoolean,
	flCount: isFiniteNumber,
	flTotal: isFiniteNumber,
	fpCount: isFiniteNumber,
	fpTotal: isFiniteNumber,
	fnCount: isFiniteNumber,
	fnTotal: isFiniteNumber,
	pauses: isFiniteNumber,
	abortReason: nullable(isOneOf(ABORT_REASONS)),
	grossField: nullable(isOneOf(['severe_loss', 'task_not_understood', 'no_signal'] as const)),
	rangeLimited: isBoolean,
	fullscreenStatus: isOneOf(FULLSCREEN_STATUSES),
	tier: isOneOf(TIERS),
	priority: isBoolean,
	durationS: isFiniteNumber,
	appVersion: isNonEmptyString,
	configVersion: isNonEmptyString,
	syncStatus: isOneOf(SYNC_STATUSES),
	startedAt: isNonEmptyString,
	completedAt: nullable(isNonEmptyString)
};
const testShape = shape<TestRecord>(TEST_SPEC);
export const isTestRecord: Guard<TestRecord> = (v): v is TestRecord => testShape(v) &&
	// Every test, simulated ones included, must carry its physical display geometry.
	!!v.displayGeometry &&
	(v.abortReason !== 'gross_recheck' || !!v.repeatOfTestId) && (!v.repeatOfTestId || v.repeatOfTestId !== v.id);

const PRESENTATION_SPEC = {
	testId: isNonEmptyString,
	seq: isFiniteNumber,
	kind: isOneOf(PRESENTATION_KINDS),
	pointId: nullable(isString),
	xDeg: isFiniteNumber,
	yDeg: isFiniteNumber,
	xPx: nullable(isFiniteNumber),
	yPx: nullable(isFiniteNumber),
	contrast: nullable(isFiniteNumber),
	rgbRendered: nullable(tupleOfNumbers(3)) as Guard<[number, number, number] | null>,
	onsetMs: isFiniteNumber,
	offsetMs: isFiniteNumber,
	framesShown: isFiniteNumber,
	frameIntervalMsMean: isFiniteNumber,
	frameIntervalMsMax: isFiniteNumber,
	stimulusDiameterDeg: isFiniteNumber,
	windowMs: isFiniteNumber,
	responseMs: nullable(isFiniteNumber),
	responseSource: nullable(isOneOf(RESPONSE_SOURCES)),
	isiMs: isFiniteNumber,
	passNumber: isFiniteNumber,
	classificationPass: nullable(isOneOf(CLASSIFICATION_PASSES))
};
export const isPresentationRow: Guard<PresentationRow> = shape<PresentationRow>(PRESENTATION_SPEC);

const POINT_RESULT_SPEC = {
	testId: isNonEmptyString,
	pointId: isNonEmptyString,
	classification: isOneOf(POINT_CLASSIFICATIONS),
	confidence: isOneOf(CONFIDENCES),
	presentationsCount: isFiniteNumber
};
export const isPointResultRow: Guard<PointResultRow> = shape<PointResultRow>(POINT_RESULT_SPEC);

const SPURIOUS_SPEC = {
	testId: isNonEmptyString,
	timestampMs: isFiniteNumber,
	responseSource: isOneOf(RESPONSE_SOURCES)
};
export const isSpuriousResponseRow: Guard<SpuriousResponseRow> = shape<SpuriousResponseRow>(SPURIOUS_SPEC);

/** A bundle is well-formed only if every child row's `testId` matches the test's own id. */
export function isTestBundle(v: unknown): v is TestBundle {
	if (!isObject(v)) return false;
	const test = v.test;
	const presentations = v.presentations;
	const pointResults = v.pointResults;
	const spurious = v.spurious;
	if (!isTestRecord(test)) return false;
	if (!arrayOf(isPresentationRow, 20_000)(presentations)) return false;
	if (!arrayOf(isPointResultRow, 200)(pointResults)) return false;
	if (!arrayOf(isSpuriousResponseRow, 2_000)(spurious)) return false;
	const testId = test.id;
	return (
		presentations.every((p) => p.testId === testId) &&
		pointResults.every((p) => p.testId === testId) &&
		spurious.every((s) => s.testId === testId)
	);
}

function deepMergeUnknown(base: unknown, override: unknown): unknown {
	if (isObject(base) && isObject(override)) {
		const out: Record<string, unknown> = { ...base };
		for (const key of Object.keys(override)) out[key] = deepMergeUnknown(base[key], override[key]);
		return out;
	}
	return override === undefined ? base : override;
}

/**
 * Accepts a caller-supplied `ConfigBundle` (e.g. the body of `POST /api/reprocess`) that may be
 * partial or malformed. Each of `protocol`/`hillOfVision`/`grid` is used only if it is an object
 * with a string `version`; its fields are then deep-merged onto the matching `DEFAULT_CONFIG`
 * section so missing nested settings fall back to the shipped defaults instead of becoming
 * `undefined` deep inside the classification engine. A section that fails the version check is
 * replaced with the default section outright.
 */
export function coerceConfigBundle(input: unknown): ConfigBundle {
	const obj = isObject(input) ? input : {};
	const section = <K extends keyof ConfigBundle>(key: K): ConfigBundle[K] => {
		const candidate = obj[key];
		if (isObject(candidate) && isNonEmptyString(candidate.version)) {
			return deepMergeUnknown(DEFAULT_CONFIG[key], candidate) as ConfigBundle[K];
		}
		return DEFAULT_CONFIG[key];
	};
	return { protocol: section('protocol'), hillOfVision: section('hillOfVision'), grid: section('grid') };
}

export function isSyncPushRequest(v: unknown): v is SyncPushRequest {
	const valid = shape<SyncPushRequest>({
		deviceId: isNonEmptyString,
		clientTimeUtc: isNonEmptyString,
		patients: arrayOf(isPatientRecord, 500),
		sessionChecks: arrayOf(isSessionCheckRecord, 500),
		tests: arrayOf(isTestBundle, 200)
	})(v);
	if (!valid) return false;
	const payload = v as SyncPushRequest;
	// One outcome per identity prevents ambiguous acknowledgements and conflicting duplicate writes.
	return [payload.patients.map((p) => p.id), payload.sessionChecks.map((c) => c.id), payload.tests.map((b) => b.test.id)]
		.every((ids) => new Set(ids).size === ids.length);
}

/**
 * Rows produced by builds before some fields existed omit them. Fill the documented defaults so the
 * strict guards above accept them; runs before `isSyncPushRequest`.
 */
export function normaliseLegacyPayload(body: unknown, fallbackTechnicianId?: string): unknown {
	if (!body || typeof body !== 'object') return body;
	const b = body as Record<string, unknown>;
	const checks = Array.isArray(b.sessionChecks) ? (b.sessionChecks as Record<string, unknown>[]) : [];
	for (const c of checks) {
		if (!c || typeof c !== 'object') continue;
		if (c.gammaSource === undefined) c.gammaSource = 'measured';
		// Early client builds recorded no technician; the authenticated pusher is the technician on that device.
		if ((c.technicianId === undefined || c.technicianId === 'unknown') && fallbackTechnicianId) c.technicianId = fallbackTechnicianId;
	}
	const tests = Array.isArray(b.tests) ? (b.tests as Record<string, unknown>[]) : [];
	for (const t of tests) {
		if (!t || typeof t !== 'object') continue;
		const rec = t.test as Record<string, unknown> | undefined;
		if (rec && rec.grossField === undefined) rec.grossField = null;
		if (rec && (rec.technicianId === undefined || rec.technicianId === 'unknown') && fallbackTechnicianId) rec.technicianId = fallbackTechnicianId;
		const pres = Array.isArray(t.presentations) ? (t.presentations as Record<string, unknown>[]) : [];
		for (const p of pres) {
			if (p.stimulusDiameterDeg === undefined) p.stimulusDiameterDeg = 0.43;
			if (p.windowMs === undefined) p.windowMs = 1500;
		}
	}
	return body;
}


/**
 * Diagnostic for a rejected sync payload: the first field that fails its guard, as a dotted path such as
 * "tests[2].presentations[17].rgbRendered = ...". Used only to build the 400 message.
 */
export function explainSyncPushRequest(v: unknown): string {
	if (!isObject(v)) return 'body is not an object';
	const failing = (spec: Record<string, Guard<unknown>>, obj: unknown, path: string): string | null => {
		if (!isObject(obj)) return `${path} is not an object`;
		for (const key of Object.keys(spec)) if (!spec[key](obj[key])) return `${path}.${key} (${obj[key] === undefined ? 'missing' : typeof obj[key]})`;
		return null;
	};
	if (!isNonEmptyString(v.deviceId)) return 'deviceId';
	if (!isNonEmptyString(v.clientTimeUtc)) return 'clientTimeUtc';
	const lists: [string, Record<string, Guard<unknown>>][] = [
		['patients', PATIENT_SPEC as unknown as Record<string, Guard<unknown>>],
		['sessionChecks', SESSION_CHECK_SPEC as unknown as Record<string, Guard<unknown>>]
	];
	for (const [name, spec] of lists) {
		const arr = v[name];
		if (!Array.isArray(arr)) return `${name} is not an array`;
		for (let i = 0; i < arr.length; i++) {
			const f = failing(spec, arr[i], `${name}[${i}]`);
			if (f) return f;
		}
	}
	const tests = v.tests;
	if (!Array.isArray(tests)) return 'tests is not an array';
	for (let i = 0; i < tests.length; i++) {
		const b = tests[i];
		if (!isObject(b)) return `tests[${i}] is not an object`;
		const t = failing(TEST_SPEC as unknown as Record<string, Guard<unknown>>, b.test, `tests[${i}].test`);
		if (t) return t;
		const parts: [string, Record<string, Guard<unknown>>][] = [
			['presentations', PRESENTATION_SPEC as unknown as Record<string, Guard<unknown>>],
			['pointResults', POINT_RESULT_SPEC as unknown as Record<string, Guard<unknown>>],
			['spurious', SPURIOUS_SPEC as unknown as Record<string, Guard<unknown>>]
		];
		for (const [name, spec] of parts) {
			const arr = b[name];
			if (!Array.isArray(arr)) return `tests[${i}].${name} is not an array`;
			for (let j = 0; j < arr.length; j++) {
				const f = failing(spec, arr[j], `tests[${i}].${name}[${j}]`);
				if (f) return f;
			}
		}
	}
	return 'unknown';
}
