/**
 * Site-scoping helpers shared by the test-, report-, reprocess- and concordance routes. `test`
 * rows have no `siteId` column — site is reached through the patient — so every route that reads a
 * single test by id needs this same two-step lookup before it can decide whether the caller may
 * see it. Admins are treated as global; every other role is confined to its own site.
 */
import type { UserRecord } from '../../domain';
import type { AppRepos } from '../../db';

export function canAccessSite(user: UserRecord, siteId: string): boolean {
	return user.role === 'admin' || user.siteId === siteId;
}

/**
 * Resolves the effective `siteId` filter for a `?siteId=` query param: an admin may request any
 * site or omit it for "all sites"; anyone else is confined to their own site and may not widen it.
 * Returns null when the requested site is not permitted (the route should respond 403).
 */
export function resolveSiteScope(url: URL, user: UserRecord): { siteId?: string } | null {
	const requested = url.searchParams.get('siteId');
	if (!requested) return { siteId: user.role === 'admin' ? undefined : user.siteId };
	if (requested !== user.siteId && user.role !== 'admin') return null;
	return { siteId: requested };
}

/** Resolves a test's site (via its patient) and whether `user` may access it. Null siteId means the test/patient was not found. */
export async function testAccess(repos: AppRepos, testId: string, user: UserRecord): Promise<{ siteId: string | null; allowed: boolean }> {
	const test = await repos.tests.byId(testId);
	if (!test) return { siteId: null, allowed: false };
	const patient = await repos.patients.byId(test.patientId);
	if (!patient) return { siteId: null, allowed: false };
	return { siteId: patient.siteId, allowed: canAccessSite(user, patient.siteId) };
}

/**
 * Batched version of `testAccess` for a bulk operation (e.g. `POST /api/reprocess`): two queries
 * total (tests by id, then their patients by id) rather than one pair of lookups per test id.
 * Returns only the ids `user` may access.
 */
export async function testsInScope(repos: AppRepos, testIds: readonly string[], user: UserRecord): Promise<string[]> {
	if (testIds.length === 0) return [];
	const tests = await repos.tests.byIds(testIds);
	const patients = await repos.patients.byIds([...new Set(tests.map((t) => t.patientId))]);
	const siteByPatient = new Map(patients.map((p) => [p.id, p.siteId]));
	return tests.filter((t) => {
		const siteId = siteByPatient.get(t.patientId);
		return siteId !== undefined && canAccessSite(user, siteId);
	}).map((t) => t.id);
}
