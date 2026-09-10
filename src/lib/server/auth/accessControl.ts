/**
 * Per-route role requirements for `/api/**` (everything except `/api/auth/**`, which is public).
 * hooks.server.ts consults this after resolving `locals.user` to return 401/403 before the route
 * handler runs, per the role table in docs/ARCHITECTURE.md §Auth model.
 */
import type { Role } from '../../domain';
import { hasRole } from './roles';

interface RoleRule {
	test: RegExp;
	minRole: Role;
}

const RULES: RoleRule[] = [
	{ test: /^\/api\/users(\/|$)/, minRole: 'admin' },
	{ test: /^\/api\/site-config(\/|$)/, minRole: 'supervisor' },
	{ test: /^\/api\/dashboard(\/|$)/, minRole: 'supervisor' },
	{ test: /^\/api\/exports(\/|$)/, minRole: 'supervisor' },
	{ test: /^\/api\/reprocess(\/|$)/, minRole: 'supervisor' },
	// Concordance marks a test's triage priority flag; treat it like the other supervisor review tools.
	{ test: /^\/api\/tests\/[^/]+\/concordance$/, minRole: 'supervisor' }
];

/** The minimum role required for an `/api/**` path, or null if any authenticated user may call it. */
export function minRoleFor(pathname: string): Role | null {
	return RULES.find((r) => r.test.test(pathname))?.minRole ?? null;
}

export function isAuthorized(userRole: Role, pathname: string): boolean {
	const min = minRoleFor(pathname);
	return min === null || hasRole(userRole, min);
}
