import { describe, expect, it } from 'vitest';
import { getRepos } from '../db';
import { createMemoryDb } from '../db/client';
import type { TestGeometryRecord } from '../domain';
import { isTestBundle } from './validation';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from './test-support/fixtures';

const geometry: TestGeometryRecord = {
 projection: 'stationary-eye-ray-plane-v1', calibrationId: 'display-1', displayLabel: 'Clinic display',
 calibratedAt: '2026-09-11T00:00:00.000Z', referenceLengthMm: 150, pxPerMm: 3,
 cssWidth: 1440, cssHeight: 900, dpr: 1, boundsPx: { left: 10, top: 10, right: 1430, bottom: 890 },
 eyeProjectionPx: { x: 720, y: 450 }, fixationPx: { x: 650, y: 450 }, gazeYawDeg: -3.5, grossDrawable: true
};
async function setup() {
 const repos = getRepos(createMemoryDb());
 const site = makeSite(); await repos.sites.create(site);
 const tech = makeUser(site.id); await repos.users.create(tech);
 const device = makeDevice(site.id); await repos.devices.upsert(device);
 const patient = makePatient(site.id); await repos.patients.upsert(patient);
 const check = makeSessionCheck(device.id, tech.id, { displayId: geometry.calibrationId }); await repos.sessionChecks.upsert(check);
 const bundle = makeTestBundle(patient.id, tech.id, device.id, check.id, { displayGeometry: geometry });
 return { repos, bundle, check };
}
describe('display geometry and bounded gross recovery persistence', () => {
 it('round-trips immutable geometry and one linked repeat without replacing the original', async () => {
  const { repos, bundle, check } = await setup();
  await repos.tests.insertBundle(bundle);
  const repeat = { ...bundle, test: { ...bundle.test, id: 'repeat-1', repeatOfTestId: bundle.test.id, abortReason: 'gross_recheck' as const, tier: 'RETEST' as const } };
  await repos.tests.insertBundle(repeat);
  expect((await repos.tests.byId(bundle.test.id))?.displayGeometry).toEqual(geometry);
  expect((await repos.tests.byId(bundle.test.id))?.tier).toBe('GREEN');
  expect((await repos.tests.byId(repeat.test.id))?.repeatOfTestId).toBe(bundle.test.id);
  expect((await repos.sessionChecks.byId(check.id))?.displayId).toBe(geometry.calibrationId);
  expect(await repos.tests.insertBundle(repeat)).toEqual({ duplicate: true });
  await expect(repos.tests.insertBundle({ ...repeat, test: { ...repeat.test, id: 'repeat-2' } })).rejects.toThrow();
 });
 it('rejects cross-eye and chained recovery but retains an interrupted recovery', async () => {
  const { repos, bundle } = await setup(); await repos.tests.insertBundle(bundle);
  const repeat = { ...bundle, test: { ...bundle.test, id: 'repeat-1', repeatOfTestId: bundle.test.id, abortReason: 'geometry_changed' as const } };
  await expect(repos.tests.insertBundle({ ...repeat, test: { ...repeat.test, eye: 'OS' } })).rejects.toThrow(/same-eye/);
  await repos.tests.insertBundle(repeat);
  await expect(repos.tests.insertBundle({ ...repeat, test: { ...repeat.test, id: 'repeat-2', repeatOfTestId: 'repeat-1' } })).rejects.toThrow(/original/);
 });
 it('validates geometry bounds and requires the recovery parent', async () => {
  const { bundle } = await setup();
  expect(isTestBundle(bundle)).toBe(true);
  const current = { ...bundle, test: { ...bundle.test, configVersion: 'protocol@1.5.0+hov@1.1.0+grid@1.1.0' } };
  expect(isTestBundle(current)).toBe(true);
  expect(isTestBundle({ ...current, test: { ...current.test, displayGeometry: null } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: null } })).toBe(true); // legacy
  expect(isTestBundle({ ...current, test: { ...current.test, displayGeometry: { ...geometry, referenceLengthMm: 100 } } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: { ...geometry, pxPerMm: 0 } } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: { ...geometry, boundsPx: { ...geometry.boundsPx, right: 2000 } } } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, abortReason: 'gross_recheck' } })).toBe(false);
 });
});
