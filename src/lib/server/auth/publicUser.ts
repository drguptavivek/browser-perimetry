/** Strips the password hash before a user record is ever serialized into a JSON response. */
import type { UserRecord } from '../../domain';

export type PublicUser = Omit<UserRecord, 'passwordHash'>;

export function toPublicUser(u: UserRecord): PublicUser {
	const { passwordHash: _passwordHash, ...rest } = u;
	return rest;
}
