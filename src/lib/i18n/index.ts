/**
 * Dotted-key translation lookup with `{param}` interpolation. `locale` is a Svelte store (not a
 * `$state` rune — this file must stay plain `.ts` so `$lib/i18n` resolves as a normal module for
 * every other route/component that imports it) so components read it reactively via `$locale`.
 * Keys are identical across en/hi/mr; a missing key falls back to English, then to the key itself.
 */
import { get, writable } from 'svelte/store';
import en from './en.json';
import hi from './hi.json';
import mr from './mr.json';

export type Locale = 'en' | 'hi' | 'mr';

type Dict = Record<string, unknown>;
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

/** Sets the active locale and persists it to localStorage (best-effort; private browsing may block it). */
export function setLocale(next: Locale): void {
	locale.set(next);
	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
	} catch {
		/* storage unavailable; the locale still switches for the current session */
	}
}

function lookup(dict: Dict, key: string): string | undefined {
	let node: unknown = dict;
	for (const part of key.split('.')) {
		if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
		node = (node as Dict)[part];
	}
	return typeof node === 'string' ? node : undefined;
}

/** Translates a dotted key for the current locale, falling back to English then the key itself. */
export function t(key: string, params?: Record<string, string | number>): string {
	const raw = lookup(DICTS[get(locale)], key) ?? lookup(DICTS.en, key) ?? key;
	if (!params) return raw;
	return raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}
