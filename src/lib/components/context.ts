/**
 * Shared Svelte context for the signed-in operator. Set once by `(app)/+layout.svelte` after the
 * client-side auth guard resolves; read by any page that needs the current user (e.g. siteId for
 * a new patient, role for gating the dashboard). The value is a `$state` object so downstream
 * reads stay reactive across navigations without re-fetching `currentUser()`.
 */
import { getContext, setContext } from 'svelte';
import type { AuthUser } from '#lib/offline/auth.js';

export type SessionUser = AuthUser;

export interface UserContext {
	user: SessionUser | null;
	/** True when the session was established via cached offline credentials. */
	offline: boolean;
}

const USER_CONTEXT_KEY = Symbol('perimetry-user');

export function setUserContext(ctx: UserContext): void {
	setContext(USER_CONTEXT_KEY, ctx);
}

/** Throws if called outside the `(app)` route group, where the layout always sets this context. */
export function getUserContext(): UserContext {
	const ctx = getContext<UserContext | undefined>(USER_CONTEXT_KEY);
	if (!ctx) throw new Error('getUserContext() used outside the (app) layout');
	return ctx;
}
