// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { UserRecord } from '#lib/domain.js';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** Resolved from the `session` cookie in hooks.server.ts; null when unauthenticated. */
			user: UserRecord | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
