/**
 * Object-literal factories for the repo/service test suites. Not imported by any production code
 * path (server-only, test-only helper — dead-code-eliminated from any client bundle regardless).
 */
import { ulid } from 'ulid';
import type { DeviceRecord, PatientRecord, Role, SessionCheckRecord, SiteRecord, TestBundle, TestGeometryRecord, TestRecord, UserRecord } from '../../domain';

export const testGeometry: TestGeometryRecord = {
	projection: 'stationary-eye-ray-plane-v1', calibrationId: 'display-1', displayLabel: 'Clinic display',
	calibratedAt: '2026-09-11T00:00:00.000Z', referenceLengthMm: 150, pxPerMm: 3,
	cssWidth: 1440, cssHeight: 900, dpr: 1, boundsPx: { left: 10, top: 10, right: 1430, bottom: 890 },
	eyeProjectionPx: { x: 720, y: 450 }, fixationPx: { x: 650, y: 450 }, gazeYawDeg: -3.5, grossDrawable: true
};

export function makeSite(overrides: Partial<SiteRecord> = {}): SiteRecord {
	return { id: ulid(), name: 'Test Site', code: `SITE-${ulid().slice(-6)}`, ...overrides };
}

export function makeUser(siteId: string, role: Role = 'technician', overrides: Partial<UserRecord> = {}): UserRecord {
	return {
		id: ulid(),
		username: `user-${ulid().slice(-8)}`,
		passwordHash: null,
		oidcSubject: null,
		role,
		siteId,
		active: true,
		createdAt: new Date().toISOString(),
		...overrides
	};
}

export function makeDevice(siteId: string, overrides: Partial<DeviceRecord> = {}): DeviceRecord {
	const now = new Date().toISOString();
	return {
		id: ulid(),
		siteId,
		label: 'Test Device',
		diagonalIn: 23.8,
		cssWidth: 1920,
		cssHeight: 1080,
		dpr: 1,
		platform: 'test',
		userAgent: 'test',
		measuredRefreshHz: 60,
		createdAt: now,
		lastSeen: now,
		...overrides
	};
}

export function makePatient(siteId: string, overrides: Partial<PatientRecord> = {}): PatientRecord {
	const now = new Date().toISOString();
	return { id: ulid(), siteId, uhid: `UH-${ulid().slice(-6)}`, name: 'Test Patient', age: 40, sex: 'female', createdAt: now, updatedAt: now, ...overrides };
}

export function makeSessionCheck(deviceId: string, technicianId: string, overrides: Partial<SessionCheckRecord> = {}): SessionCheckRecord {
	return {
		id: ulid(),
		deviceId,
		technicianId,
		gamma1: 1,
		gamma2: 1,
		gammaUsed: 1,
		gammaSource: 'measured',
		darkStepsOk: true,
		angleOk: true,
		ambientOk: true,
		timestamp: new Date().toISOString(),
		...overrides
	};
}

export function makeTestBundle(
	patientId: string,
	technicianId: string,
	deviceId: string,
	sessionCheckId: string,
	overrides: Partial<TestRecord> = {}
): TestBundle {
	const now = new Date().toISOString();
	const test: TestRecord = {
		id: ulid(),
		patientId,
		testDate: '2024-01-01',
		technicianId,
		deviceId,
		sessionCheckId,
		eye: 'OD',
		nearCorrection: false,
		fixationTarget: 'standard',
		gridVariant: '24-2',
		omittedPoints: [],
		viewingDistanceMm: 380,
		backgroundFraction: 0.1,
		cMaxDevice: 9,
		cF: 0.5,
		anchorStatus: 'ok',
		anchorPresentations: 6,
		blindSpotXy: { x: 15.5, y: -1.5 },
		blindSpotStatus: 'mapped',
		reliable: true,
		flCount: 0,
		flTotal: 5,
		fpCount: 0,
		fpTotal: 10,
		fnCount: 0,
		fnTotal: 3,
		pauses: 0,
		abortReason: null,
		grossField: null,
		rangeLimited: false,
		fullscreenStatus: 'fullscreen',
		tier: 'GREEN',
		priority: false,
		durationS: 300,
		appVersion: '1.0.0',
		configVersion: 'protocol@1.5.0+hov@1.1.0+grid@1.1.0',
		displayGeometry: testGeometry,
		syncStatus: 'synced',
		startedAt: now,
		completedAt: now,
		...overrides
	};
	return { test, presentations: [], pointResults: [], spurious: [] };
}
