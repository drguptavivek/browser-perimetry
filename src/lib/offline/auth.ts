/**
 * Cached-credential login (see ARCHITECTURE.md "Auth model"). An online login always goes through
 * the server; on success it caches the argon2id password hash the server returns so the same
 * technician can log in again without connectivity. Offline verification re-derives the hash in pure
 * JS with `@noble/hashes` (the server's native `@node-rs/argon2` module cannot run in the browser)
 * and compares it to the cached hash in constant time. Cached credentials are dropped whenever
 * `/api/sync` reports the user as revoked (see sync.ts `applyResponse`).
 */
import { argon2idAsync } from '@noble/hashes/argon2.js';
import type { Role } from '../domain';
import { offlineDb, type CachedCredential } from './schema';
import { isOnline } from './store';

const SESSION_KEY = 'authSession';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface AuthUser {
	userId: string;
	username: string;
	role: Role;
	siteId: string;
}

export interface CurrentUser {
	user: AuthUser;
	offline: boolean;
}

interface StoredSession {
	user: AuthUser;
	expiresAt: string;
}

function isTransportFailure(error: unknown): boolean {
	return error instanceof TypeError;
}

function parseCurrentUserResponse(raw: unknown, fallbackId?: string): AuthUser {
	if (!raw || typeof raw !== 'object') throw new Error('auth response is malformed');
	const body = raw as { user?: unknown };
	if (!body.user || typeof body.user !== 'object') throw new Error('auth response is malformed');
	const value = body.user as Record<string, unknown>;
	const userId = typeof value.id === 'string' ? value.id : typeof value.userId === 'string' ? value.userId : fallbackId;
	if (!userId || typeof value.username !== 'string' || typeof value.role !== 'string' || typeof value.siteId !== 'string') throw new Error('auth response is malformed');
	return { userId, username: value.username, role: value.role as Role, siteId: value.siteId };
}

// -- argon2id PHC parsing / verification: pure and testable without Dexie or the network --

export interface ParsedArgon2Hash {
	version: number;
	memoryCostKib: number;
	timeCost: number;
	parallelism: number;
	salt: Uint8Array;
	hash: Uint8Array;
}

/** Matches the PHC string `@node-rs/argon2` produces, e.g. `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`. */
const PHC_RE = /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export function parseArgon2idPhc(phc: string): ParsedArgon2Hash {
	const m = PHC_RE.exec(phc);
	if (!m) throw new Error('unrecognised argon2id hash format');
	return {
		version: Number(m[1]),
		memoryCostKib: Number(m[2]),
		timeCost: Number(m[3]),
		parallelism: Number(m[4]),
		salt: base64ToBytes(m[5]),
		hash: base64ToBytes(m[6])
	};
}

/** Standard (non-URL-safe) base64 without padding, as used by the Argon2 PHC string format. */
function base64ToBytes(b64: string): Uint8Array {
	const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
	const bin = atob(padded);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
	return diff === 0;
}

/** Verifies `password` against a `$argon2id$...` PHC hash, deriving with the hash's own cost parameters. */
export async function verifyArgon2id(password: string, phc: string): Promise<boolean> {
	let parsed: ParsedArgon2Hash;
	try {
		parsed = parseArgon2idPhc(phc);
	} catch {
		return false;
	}
	const derived = await argon2idAsync(password, parsed.salt, {
		t: parsed.timeCost,
		m: parsed.memoryCostKib,
		p: parsed.parallelism,
		version: parsed.version,
		dkLen: parsed.hash.length
	});
	return timingSafeEqual(derived, parsed.hash);
}

// -- session (kv-backed, 12 h TTL) --

async function setSession(user: AuthUser): Promise<void> {
	const session: StoredSession = { user, expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString() };
	await offlineDb().kv.put({ key: SESSION_KEY, value: session });
}

async function clearSession(): Promise<void> {
	await offlineDb().kv.delete(SESSION_KEY);
}

async function readSession(): Promise<StoredSession | undefined> {
	const row = await offlineDb().kv.get(SESSION_KEY);
	const session = row?.value as StoredSession | undefined;
	if (!session) return undefined;
	if (new Date(session.expiresAt).getTime() <= Date.now()) {
		await clearSession();
		return undefined;
	}
	return session;
}

/** Reads the browser's cached session without contacting the server. Sync uses this to scope its
 * payload; a sync cycle must never turn an offline queue flush into an `/api/auth/me` call. */
export async function getCachedUser(): Promise<AuthUser | null> {
	return (await readSession())?.user ?? null;
}

/** Invalidates the active browser identity after the server rejects its session or authorisation. */
export async function clearActiveAuth(userId?: string): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.credentials, db.kv, async () => {
		const session = (await db.kv.get(SESSION_KEY))?.value as StoredSession | undefined;
		const activeId = session?.user.userId;
		if (!userId || !activeId || activeId === userId) await db.kv.delete(SESSION_KEY);
		if (userId) await db.credentials.delete(userId);
		else if (activeId) await db.credentials.delete(activeId);
	});
}

// -- login / logout / currentUser --

export interface LoginResult {
	user: AuthUser;
	offline: boolean;
}

interface LoginApiResponse {
	/** The server returns `id`; older builds returned `userId`. Both are accepted. */
	user: { id?: string; userId?: string; username: string; role: Role; siteId: string };
	credentialCache: { passwordHash: string };
}

export async function login(username: string, password: string): Promise<LoginResult> {
	if (isOnline()) {
		try {
			const res = await fetch('/api/auth/login', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ username, password })
			});
			if (res.ok) {
				const body = (await res.json()) as LoginApiResponse;
				const userId = body.user.id ?? body.user.userId;
				if (!userId) throw new Error('login response without a user id');
				const user: AuthUser = { userId, username: body.user.username, role: body.user.role, siteId: body.user.siteId };
				const cred: CachedCredential = {
					userId,
					username: user.username,
					role: user.role,
					siteId: user.siteId,
					passwordHash: body.credentialCache.passwordHash,
					cachedAt: new Date().toISOString(),
					revoked: false
				};
				await offlineDb().credentials.put(cred);
				await setSession(user);
				return { user, offline: false };
			}
			if (res.status === 401) throw new Error('invalid credentials');
			if (res.status === 403) throw new Error('account disabled');
			// A reachable server that answered anything else is not a reason to trust the offline cache.
			throw new Error(`login failed (${res.status})`);
		} catch (err) {
			if (err instanceof Error && !(err instanceof TypeError)) throw err; // fetch itself throws TypeError on network failure
			// network error / server unreachable despite navigator.onLine: fall through to the cached credential
		}
	}
	return loginOffline(username, password);
}

async function loginOffline(username: string, password: string): Promise<LoginResult> {
	const cred = await offlineDb().credentials.where('username').equals(username).first();
	if (!cred || cred.revoked) throw new Error('no cached credentials for offline login');
	const ok = await verifyArgon2id(password, cred.passwordHash);
	if (!ok) throw new Error('invalid credentials');
	const user: AuthUser = { userId: cred.userId, username: cred.username, role: cred.role as Role, siteId: cred.siteId };
	await setSession(user);
	return { user, offline: true };
}

/**
 * The signed-in user, or null. Re-checks with the server when online so that a session revoked
 * server-side is caught immediately rather than waiting for the next sync.
 */
export async function currentUser(): Promise<CurrentUser | null> {
	const session = await readSession();
	if (!session && !isOnline()) return null;
	if (isOnline()) {
		try {
			const res = await fetch('/api/auth/me');
			if (res.ok) {
				const user = parseCurrentUserResponse(await res.json(), session?.user.userId);
				// A valid server session with no stored one (storage cleared, or a login interrupted before it was
				// written) is rebuilt locally so offline use keeps working.
				if (!session || session.user.userId !== user.userId || session.user.siteId !== user.siteId || session.user.role !== user.role) await setSession(user);
				return { user, offline: false };
			}
			if (res.status === 401 || res.status === 403) {
				if (session) await clearActiveAuth(session.user.userId);
				return null;
			}
			throw new Error(`auth check failed (${res.status})`);
		} catch (error) {
			if (!isTransportFailure(error)) throw error;
			/* server unreachable despite navigator.onLine; fall back to the cached session */
		}
	}
	if (!session) return null;
	return { user: session.user, offline: true };
}

export async function logout(): Promise<void> {
	await clearSession();
	if (isOnline()) {
		try {
			await fetch('/api/auth/logout', { method: 'POST' });
		} catch {
			/* best effort; the local session is cleared regardless */
		}
	}
}
