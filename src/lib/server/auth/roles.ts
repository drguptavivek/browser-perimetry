/** Role hierarchy: admin includes supervisor privileges, supervisor includes technician's. */
import type { Role } from '../../domain';

const RANK: Record<Role, number> = { technician: 0, supervisor: 1, admin: 2 };

export function hasRole(role: Role, minimum: Role): boolean {
	return RANK[role] >= RANK[minimum];
}
