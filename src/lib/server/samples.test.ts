/**
 * Sample-report generator (run with `npm run samples`, needs the built server on :3000 and the seeded tech user).
 * For every scenario it simulates both eyes with the same defect family, saves the JSON bundles under
 * samples/json/, and pushes them to the server as patients named after the scenario so the reports can be
 * opened and screenshotted (tests/e2e/samples.spec.ts writes samples/png/ and samples/index.html).
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ulid } from 'ulid';
import { simulateTest } from '../psychophysics/simulation/harness';
import { FIELDS, randomNoiseField, type FieldName, type SyntheticField } from '../psychophysics/fixtures/fields';
import type { PersonaName } from '../psychophysics/simulation/personas';
import { createRng } from '../psychophysics/rng';
import { DEFAULT_CONFIG } from '../psychophysics/config';
import { bundleFromRun } from './bundle';
import type { PatientRecord, SessionCheckRecord, SyncPushRequest } from '../domain';

interface SampleScenario {
	central?: boolean;
	name: string;
	field: FieldName;
	persona: PersonaName;
	age: number;
	sex: 'male' | 'female' | 'other';
}

export const SAMPLE_SCENARIOS: SampleScenario[] = [
	{ name: 'Plain 24-2 normal', field: 'normal', persona: 'typical', age: 45, sex: 'female', central: false },
	{ name: 'Normal 45', field: 'normal', persona: 'typical', age: 45, sex: 'female' },
	{ name: 'Normal 72', field: 'normal', persona: 'typical', age: 72, sex: 'male' },
	{ name: 'Normal noisy', field: 'random_noise', persona: 'typical', age: 58, sex: 'female' },
	{ name: 'Early nasal step', field: 'early_nasal_step', persona: 'typical', age: 60, sex: 'male' },
	{ name: 'Nasal step', field: 'nasal_step', persona: 'typical', age: 63, sex: 'female' },
	{ name: 'Superior arcuate', field: 'arcuate', persona: 'typical', age: 66, sex: 'male' },
	{ name: 'Inferior arcuate', field: 'inferior_arcuate', persona: 'typical', age: 61, sex: 'female' },
	{ name: 'Paracentral MVZ', field: 'paracentral_mvz', persona: 'typical', age: 55, sex: 'male' },
	{ name: 'Small paracentral', field: 'small_paracentral_scotoma', persona: 'typical', age: 52, sex: 'female' },
	{ name: 'Temporal wedge', field: 'temporal_wedge', persona: 'typical', age: 64, sex: 'male' },
	{ name: 'Double arcuate', field: 'double_arcuate', persona: 'typical', age: 70, sex: 'female' },
	{ name: 'Concentric', field: 'concentric_peripheral', persona: 'typical', age: 68, sex: 'male' },
	{ name: 'Tunnel', field: 'tunnel', persona: 'typical', age: 71, sex: 'female' },
	{ name: 'Central island', field: 'central_island', persona: 'typical', age: 74, sex: 'male' },
	{ name: 'Hemianopia right', field: 'hemianopia', persona: 'typical', age: 59, sex: 'female' },
	{ name: 'Hemianopia left', field: 'hemianopia_left', persona: 'typical', age: 62, sex: 'male' },
	{ name: 'Quadrantanopia', field: 'quadrantanopia_superior', persona: 'typical', age: 57, sex: 'female' },
	{ name: 'Altitudinal', field: 'altitudinal_superior', persona: 'typical', age: 65, sex: 'male' },
	{ name: 'Central scotoma', field: 'central_scotoma', persona: 'typical', age: 76, sex: 'female' },
	{ name: 'Ring scotoma', field: 'ring_scotoma', persona: 'typical', age: 38, sex: 'male' },
	{ name: 'Scattered retinal', field: 'scattered_retinal', persona: 'typical', age: 54, sex: 'female' },
	{ name: 'Generalised depression', field: 'generalised_depression', persona: 'elderly_cataract', age: 73, sex: 'male' },
	{ name: 'Ptosis', field: 'superior_depression_ptosis', persona: 'typical', age: 69, sex: 'female' },
	{ name: 'Anxious presser', field: 'normal', persona: 'anxious', age: 41, sex: 'male' },
	{ name: 'Unsteady fixation', field: 'normal', persona: 'unsteady_fixation', age: 48, sex: 'female' },
	{ name: 'Fatigued arcuate', field: 'arcuate', persona: 'fatigued', age: 67, sex: 'male' },
	{ name: 'Non-responder', field: 'normal', persona: 'non_responder', age: 80, sex: 'female' },
	{ name: 'Total loss', field: 'total_loss', persona: 'typical', age: 77, sex: 'male' }
];

const BASE = process.env.SAMPLES_BASE_URL ?? 'http://localhost:3000';

describe('sample reports', () => {
	it('simulates OD/OS pairs per scenario, writes JSON, and pushes them to the local server', async () => {
		if (!process.env.WRITE_SAMPLES) return;
		mkdirSync('samples/json', { recursive: true });
		const login = await fetch(`${BASE}/api/auth/login`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: BASE },
			body: JSON.stringify({ username: 'tech', password: 'tech123' })
		});
		expect(login.ok).toBe(true);
		const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
		const user = ((await login.json()) as { user: { id: string; siteId: string } }).user;
		const now = new Date().toISOString();
		const today = now.slice(0, 10);
		const deviceId = ulid();
		const sessionCheck: SessionCheckRecord = { id: ulid(), deviceId, technicianId: user.id, gamma1: 2.2, gamma2: 2.2, gammaUsed: 2.2, gammaSource: 'measured', darkStepsOk: true, angleOk: true, ambientOk: true, timestamp: now };
		const index: { name: string; field: string; persona: string; patientId: string; tests: { eye: string; id: string; tier: string }[] }[] = [];
		let seed = 1;
		for (const sc of SAMPLE_SCENARIOS) {
			const patient: PatientRecord = { id: ulid(), siteId: user.siteId, uhid: `SAMPLE-${sc.name.replace(/[^A-Za-z0-9]+/g, '-')}`.toUpperCase(), name: `${sc.name} (${sc.persona})`, age: sc.age, sex: sc.sex, createdAt: now, updatedAt: now };
			const field: SyntheticField = sc.field === 'random_noise' ? randomNoiseField(createRng(seed)) : FIELDS[sc.field];
			const tests = [];
			for (const eye of ['OD', 'OS'] as const) {
				const cfg = structuredClone(DEFAULT_CONFIG);
				if (sc.central === false) cfg.protocol.central_supplement.enabled = false;
				const run = simulateTest({ field, eye, seed: seed++, persona: sc.persona, ageYears: sc.age, cfg });
				if (sc.central === false) expect(run.result.gridVariant).toBe('24-2');
				const bundle = bundleFromRun(run.runner, {
					patientId: patient.id,
					technicianId: user.id,
					deviceId,
					sessionCheckId: sessionCheck.id,
					testDate: today,
					nearCorrection: false,
					fixationTarget: 'standard',
					fullscreenStatus: 'fullscreen',
					appVersion: 'samples',
					displayGeometry: { projection: 'stationary-eye-ray-plane-v1', calibrationId: 'synthetic-fixture', displayLabel: 'Synthetic fixture geometry (not a calibrated display)', calibratedAt: now, referenceLengthMm: 150, pxPerMm: 3, cssWidth: 1920, cssHeight: 1080, dpr: 1, boundsPx: { left: 0, top: 0, right: 1920, bottom: 1080 }, eyeProjectionPx: { x: 960, y: 540 }, fixationPx: { x: 960, y: 540 }, gazeYawDeg: 0, grossDrawable: true },
					startedAt: now,
					completedAt: now,
					durationS: Math.round(run.durationMs / 1000)
				});
				const slug = `${sc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${eye}`;
				writeFileSync(`samples/json/${slug}.json`, JSON.stringify({ scenario: sc, eye, result: run.result, bundle }, null, 2));
				tests.push({ eye, id: bundle.test.id, tier: run.result.tier, bundle });
			}
			const push: SyncPushRequest = { deviceId, clientTimeUtc: new Date().toISOString(), patients: [patient], sessionChecks: [sessionCheck], tests: tests.map((t) => t.bundle) };
			const res = await fetch(`${BASE}/api/sync`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, cookie }, body: JSON.stringify(push) });
			expect(res.ok, `${sc.name}: ${res.status} ${await res.text().catch(() => '')}`).toBe(true);
			index.push({ name: sc.name, field: sc.field, persona: sc.persona, patientId: patient.id, tests: tests.map((t) => ({ eye: t.eye, id: t.id, tier: t.tier })) });
		}
		writeFileSync('samples/index.json', JSON.stringify(index, null, 2));
	});
});
