/**
 * `buildSyncPushRequest` is the only Dexie/network-free part of sync.ts (the rest reads IndexedDB
 * and calls `fetch`, neither of which is available under vitest's node environment without
 * `fake-indexeddb`, which isn't installed) — so it's what gets unit-tested directly.
 */
import { describe, expect, it } from 'vitest';
import type { PatientRecord, SessionCheckRecord, TestBundle } from '../domain';
import { buildSyncPushRequest } from './sync';

const patient: PatientRecord = {
	id: 'pat1',
	siteId: 'site1',
	uhid: 'UH-1',
	name: 'Test Patient',
	age: 50,
	sex: 'female',
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z'
};

const sessionCheck: SessionCheckRecord = {
	id: 'chk1',
	deviceId: 'dev1',
	technicianId: 'tech1',
	gamma1: 2.2,
	gamma2: 2.2,
	gammaUsed: 2.2,
	gammaSource: 'measured',
	darkStepsOk: true,
	angleOk: true,
	ambientOk: true,
	timestamp: '2026-01-01T00:00:00.000Z'
};

const bundle: TestBundle = {
	test: {
		id: 'test1',
		patientId: 'pat1',
		testDate: '2026-01-01',
		technicianId: 'tech1',
		deviceId: 'dev1',
		sessionCheckId: 'chk1',
		eye: 'OD',
		nearCorrection: false,
		fixationTarget: 'standard',
		gridVariant: '24-2',
		omittedPoints: [],
		viewingDistanceMm: 380,
		backgroundFraction: 0.1,
		cMaxDevice: 9,
		cF: 0.15,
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
		durationS: 240,
		appVersion: '0.0.1',
		configVersion: 'protocol@1.0.0+hov@1.0.0+grid@1.0.0',
		syncStatus: 'pending',
		startedAt: '2026-01-01T00:00:00.000Z',
		completedAt: '2026-01-01T00:04:00.000Z'
	},
	presentations: [],
	pointResults: [],
	spurious: []
};

describe('buildSyncPushRequest', () => {
	it('assembles the request verbatim from its arguments', () => {
		const req = buildSyncPushRequest('device1', '2026-01-01T00:05:00.000Z', [patient], [sessionCheck], [bundle]);
		expect(req).toEqual({
			deviceId: 'device1',
			clientTimeUtc: '2026-01-01T00:05:00.000Z',
			patients: [patient],
			sessionChecks: [sessionCheck],
			tests: [bundle]
		});
	});

	it('accepts empty arrays (nothing queued yet still produces a valid request shape)', () => {
		const req = buildSyncPushRequest('device1', '2026-01-01T00:05:00.000Z', [], [], []);
		expect(req.patients).toEqual([]);
		expect(req.sessionChecks).toEqual([]);
		expect(req.tests).toEqual([]);
		expect(req.deviceId).toBe('device1');
	});

	it('does not mutate or drop fields on the entities it is given', () => {
		const req = buildSyncPushRequest('device1', '2026-01-01T00:05:00.000Z', [patient], [], [bundle]);
		expect(req.patients[0]).toBe(patient); // same reference: no cloning/field-dropping
		expect(req.tests[0]).toBe(bundle);
	});
});
