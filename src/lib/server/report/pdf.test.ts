import { expect, it } from 'vitest';
import { renderReportPdf } from './pdf';
import { makeDevice, makePatient, makeSessionCheck, makeSite, makeTestBundle, makeUser } from '../test-support/fixtures';

it.each(['24-2', '24-2-custom-central'] as const)('renders a bounded %s PDF without recursive footer pagination', async (gridVariant) => {
 const site = makeSite(); const user = makeUser(site.id); const device = makeDevice(site.id);
 const patient = makePatient(site.id); const sessionCheck = makeSessionCheck(device.id, user.id);
 const bundle = makeTestBundle(patient.id, user.id, device.id, sessionCheck.id, { gridVariant, anchorPresentations: 0, anchorStatus: 'unreliable', tier: 'RETEST', reliable: false, abortReason: 'geometry_changed' });
 const pdf = await renderReportPdf({ ...bundle, patient, site, technicianUsername: user.username, deviceLabel: device.label, sessionCheck });
 expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
 expect(pdf.length).toBeGreaterThan(1000);
 expect(pdf.length).toBeLessThan(200_000);
 const pages = pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? [];
 expect(pages.length).toBeGreaterThan(0);
 expect(pages.length).toBeLessThanOrEqual(3); // no pages containing only recursive footer text
});
