/**
 * Dotted-key translation lookup with `{param}` interpolation. `locale` is a Svelte store (not a
 * `$state` rune — this file must stay plain `.ts` so `#lib/i18n` resolves as a normal module for
 * every other route/component that imports it) so components read it reactively via `$locale`.
 * Keys are identical across en/hi/mr; a missing key falls back to English, then to the key itself.
 */
import { fromStore, writable } from 'svelte/store';
import en from './en.json';
import hi from './hi.json';
import mr from './mr.json';
import { interpolate, lookup, renderMessages, type Dict, type Message, type Params } from './format';

export type Locale = 'en' | 'hi' | 'mr';

const DICTS: Record<Locale, Dict> = { en, hi, mr };
const STORAGE_KEY = 'perimetry.locale';

function isLocale(v: unknown): v is Locale {
	return v === 'en' || v === 'hi' || v === 'mr';
}

function readStoredLocale(): Locale {
	try {
		const v = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
		return isLocale(v) ? v : 'en';
	} catch {
		return 'en';
	}
}

/** Reactive current locale. Subscribe with `$locale` in a component, or `get(locale)` elsewhere. */
export const locale = writable<Locale>(readStoredLocale());

/** Reading `.current` inside a template or effect subscribes it, so `t()` re-renders when the locale changes. */
const activeLocale = fromStore(locale);

if (typeof document !== 'undefined') locale.subscribe((next) => (document.documentElement.lang = next));

/** Sets the active locale and persists it to localStorage (best-effort; private browsing may block it). */
export function setLocale(next: Locale): void {
	locale.set(next);
	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
	} catch {
		/* storage unavailable; the locale still switches for the current session */
	}
}

/** Translates a dotted key for the current locale, falling back to English then the key itself. */
export function t(key: string, params?: Params): string {
	return interpolate(lookup(DICTS[activeLocale.current], key) ?? lookup(DICTS.en, key) ?? key, params);
}

/** Renders engine messages (result action, interpretation) in the current locale. */
export function tMessages(messages: readonly Message[]): string {
	return renderMessages(messages, t);
}
