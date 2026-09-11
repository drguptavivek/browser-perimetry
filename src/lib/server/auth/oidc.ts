/**
 * OIDC login (Keycloak first) via openid-client v6. Issuer discovery is cached for the process
 * lifetime; PKCE verifier + state travel in a short-lived cookie (see hooks/route for cookie name).
 * Role comes from claim `OIDC_ROLE_CLAIM` (default `roles`, an array — Keycloak's
 * `realm_access.roles` is also checked), site from claim `OIDC_SITE_CLAIM` (default `site`,
 * matched against `site.code`). First login for a subject auto-provisions a user row.
 */
import * as client from 'openid-client';
import { ulid } from 'ulid';
import type { Role, UserRecord } from '../../domain';
import type { Repos } from '../../db/repositories';

const ROLE_PRIORITY: Role[] = ['admin', 'supervisor', 'technician'];

function requiredEnv(name: string): string {
	const v = process.env[name];
	if (!v) throw new Error(`Missing required env var ${name}`);
	return v;
}

export function oidcConfigured(): boolean {
	return Boolean(process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID);
}

/**
 * openid-client derives the redirect_uri it sends to the token endpoint from the callback
 * request's own URL (stripped of its query string) — there is no supported way to override that
 * at the callback step. So `OIDC_REDIRECT_URI`, if set, only matters at the *start* of the flow,
 * and it must exactly equal what the server resolves the callback URL to be (i.e. it should agree
 * with adapter-node's `ORIGIN` env var behind a reverse proxy); otherwise leave it unset and this
 * derives the callback URL from the incoming request's own origin, which is correct as long as
 * `ORIGIN` (or no proxy) is configured correctly.
 */
export function resolveRedirectUri(requestUrl: URL): string {
	return process.env.OIDC_REDIRECT_URI ?? new URL('/api/auth/oidc/callback', requestUrl.origin).toString();
}

let configPromise: Promise<client.Configuration> | null = null;

async function getConfig(): Promise<client.Configuration> {
	if (!configPromise) {
		const issuer = new URL(requiredEnv('OIDC_ISSUER'));
		const clientId = requiredEnv('OIDC_CLIENT_ID');
		const clientSecret = process.env.OIDC_CLIENT_SECRET;
		configPromise = client.discovery(issuer, clientId, clientSecret ? { client_secret: clientSecret } : undefined).catch((err) => {
			configPromise = null; // a transient IdP outage must not be cached until restart
			throw err;
		});
	}
	return configPromise;
}

export interface OidcStart {
	url: string;
	state: string;
	codeVerifier: string;
}

export async function buildOidcStartUrl(redirectUri: string): Promise<OidcStart> {
	const config = await getConfig();
	const codeVerifier = client.randomPKCECodeVerifier();
	const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
	const state = client.randomState();
	const url = client.buildAuthorizationUrl(config, {
		redirect_uri: redirectUri,
		scope: 'openid profile email',
		code_challenge: codeChallenge,
		code_challenge_method: 'S256',
		state
	});
	return { url: url.href, state, codeVerifier };
}

export interface OidcClaims {
	subject: string;
	username: string;
	role: Role | null;
	siteCode: string | null;
}

function asStringArray(v: unknown): string[] {
	if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
	return typeof v === 'string' ? [v] : [];
}

function extractRole(claims: Record<string, unknown>): Role | null {
	const roleClaim = process.env.OIDC_ROLE_CLAIM ?? 'roles';
	const direct = asStringArray(claims[roleClaim]);
	const realmAccess = claims.realm_access as { roles?: unknown } | undefined;
	const fromRealm = asStringArray(realmAccess?.roles);
	const roles = new Set([...direct, ...fromRealm]);
	return ROLE_PRIORITY.find((r) => roles.has(r)) ?? null;
}

function extractSiteCode(claims: Record<string, unknown>): string | null {
	const siteClaim = process.env.OIDC_SITE_CLAIM ?? 'site';
	const v = claims[siteClaim];
	return typeof v === 'string' && v.length > 0 ? v : null;
}

/** Exchanges the callback for tokens and returns the ID-token claims mapped to our domain. */
export async function completeOidcCallback(
	currentUrl: URL,
	expected: { state: string; codeVerifier: string }
): Promise<OidcClaims> {
	const config = await getConfig();
	const tokens = await client.authorizationCodeGrant(config, currentUrl, {
		expectedState: expected.state,
		pkceCodeVerifier: expected.codeVerifier
	});
	const claims = tokens.claims();
	if (!claims || typeof claims.sub !== 'string') throw new Error('OIDC response had no subject claim');
	const raw = claims as unknown as Record<string, unknown>;
	const username = typeof raw.preferred_username === 'string' ? raw.preferred_username : typeof raw.email === 'string' ? raw.email : claims.sub;
	return { subject: claims.sub, username, role: extractRole(raw), siteCode: extractSiteCode(raw) };
}

/** Finds the user for this OIDC subject, or provisions one on first login. */
export async function provisionOidcUser(repos: Repos, claims: OidcClaims): Promise<UserRecord> {
	const existing = await repos.users.byOidcSubject(claims.subject);
	if (existing) return existing;

	if (!claims.role) throw new Error(`OIDC login has no recognized role claim for subject ${claims.subject}`);
	if (!claims.siteCode) throw new Error(`OIDC login has no site claim for subject ${claims.subject}`);
	const site = await repos.sites.byCode(claims.siteCode);
	if (!site) throw new Error(`OIDC site claim "${claims.siteCode}" does not match a known site`);

	const user: UserRecord = {
		id: ulid(),
		username: claims.username,
		passwordHash: null,
		oidcSubject: claims.subject,
		role: claims.role,
		siteId: site.id,
		active: true,
		createdAt: new Date().toISOString()
	};
	await repos.users.create(user);
	return user;
}
