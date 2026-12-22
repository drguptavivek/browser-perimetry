import { describe, expect, it } from 'vitest';
import { getRepos } from '../db';
import { createMemoryDb } from '../db/client';
import { isTestBundle } from './validation';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser, testGeometry as geometry } from './test-support/fixtures';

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
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: null } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, configVersion: 'protocol@1.0.0+hov@1.0.0+grid@1.0.0', displayGeometry: null } })).toBe(false);
  // The recorded reference length is the test's own; it is range-checked, never compared with today's constant.
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: { ...geometry, referenceLengthMm: 100 } } })).toBe(true);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: { ...geometry, referenceLengthMm: 0 } } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: { ...geometry, pxPerMm: 0 } } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, displayGeometry: { ...geometry, boundsPx: { ...geometry.boundsPx, right: 2000 } } } })).toBe(false);
  expect(isTestBundle({ ...bundle, test: { ...bundle.test, abortReason: 'gross_recheck' } })).toBe(false);
 });
});
