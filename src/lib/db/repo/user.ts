/** Drizzle implementation of UserRepo. */
import { eq } from 'drizzle-orm';
import type { UserRecord } from '../../domain';
import type { UserRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';

// The schema stores `role` as an untyped text column, so Drizzle infers `string`; narrow it here
// at the one boundary where rows leave the database, rather than casting at every call site.
type UserRow = typeof schema.user.$inferSelect;
function toUserRecord(row: UserRow): UserRecord {
	return { ...row, role: row.role as UserRecord['role'] };
}

export function createUserRepo(db: Db): UserRepo {
	return {
		async byId(id: string): Promise<UserRecord | null> {
			const row = db.select().from(schema.user).where(eq(schema.user.id, id)).get();
			return row ? toUserRecord(row) : null;
		},

		async byUsername(username: string): Promise<UserRecord | null> {
			const row = db.select().from(schema.user).where(eq(schema.user.username, username)).get();
			return row ? toUserRecord(row) : null;
		},

		async byOidcSubject(sub: string): Promise<UserRecord | null> {
			const row = db.select().from(schema.user).where(eq(schema.user.oidcSubject, sub)).get();
			return row ? toUserRecord(row) : null;
		},

		async list(siteId?: string): Promise<UserRecord[]> {
			const q = db.select().from(schema.user);
			return (siteId ? q.where(eq(schema.user.siteId, siteId)) : q).all().map(toUserRecord);
		},

		async create(u: UserRecord): Promise<void> {
			db.insert(schema.user).values(u).run();
		},

		async update(
			id: string,
			patch: Partial<Pick<UserRecord, 'passwordHash' | 'role' | 'active' | 'siteId' | 'oidcSubject'>>
		): Promise<void> {
			if (Object.keys(patch).length === 0) return;
			db.update(schema.user).set(patch).where(eq(schema.user.id, id)).run();
		},

		/**
		 * The schema has no "deactivated at" column, so we cannot truly filter by `sinceIso`.
		 * Returning every currently inactive user id regardless of `sinceIso` is the simple,
		 * safe behaviour documented for the sync revocation pull: a device just drops cached
		 * credentials for ids it is told about, which is harmless to repeat.
		 */
		async revokedSince(_sinceIso: string | null): Promise<string[]> {
			const rows = db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.active, false)).all();
			return rows.map((r) => r.id);
		}
	};
}
