/**
 * The session wizard is entirely client-driven (Dexie, canvas, requestAnimationFrame all need a
 * browser) so it never runs on the server.
 */
import type { PageLoad } from './$types';

export const ssr = false;

export const load: PageLoad = ({ params }) => {
	return { patientId: params.patientId };
};
