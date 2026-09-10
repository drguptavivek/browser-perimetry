/** Drizzle implementation of SessionRepo: repo-backed session cookies (see src/lib/server/auth/session.ts). */
import { eq, lt } from 'drizzle-orm';
import { ulid } from 'ulid';
import type { UserRecord } from '../../domain';
import type { SessionRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';

export function createSessionRepo(db: Db): SessionRepo {
	return {
		async create(userId: string, ttlHours: number): Promise<{ id: string; expiresAt: string }> {
			const id = ulid();
			const now = new Date();
			const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000).toISOString();
			db.insert(schema.authSession).values({ id, userId, createdAt: now.toISOString(), expiresAt }).run();
			return { id, expiresAt };
		},

		async userForSession(sessionId: string): Promise<UserRecord | null> {
			const nowIso = new Date().toISOString();
			const row = db
				.select({ user: schema.user, expiresAt: schema.authSession.expiresAt })
				.from(schema.authSession)
				.innerJoin(schema.user, eq(schema.authSession.userId, schema.user.id))
				.where(eq(schema.authSession.id, sessionId))
				.get();
			if (!row || row.expiresAt <= nowIso) return null;
			return { ...row.user, role: row.user.role as UserRecord['role'] };
		},

		async destroy(sessionId: string): Promise<void> {
			db.delete(schema.authSession).where(eq(schema.authSession.id, sessionId)).run();
		},

		async purgeExpired(): Promise<number> {
			const nowIso = new Date().toISOString();
			const result = db.delete(schema.authSession).where(lt(schema.authSession.expiresAt, nowIso)).run();
			return result.changes;
		}
	};
}
