import { describe, expect, it } from 'vitest';
import en from './en.json';
import hi from './hi.json';
import mr from './mr.json';
import type { Dict } from './format';

const flatten = (dict: Dict, prefix = ''): [string, string][] =>
	Object.entries(dict).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v] as [string, string]] : v && typeof v === 'object' ? flatten(v as Dict, `${prefix}${k}.`) : []));
const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

const english = flatten(en).filter(([k]) => !k.startsWith('_meta'));
/** Identical in every language on purpose. */
const SAME_AS_ENGLISH = new Set(['op.patient.uhid']);

describe.each([['hi', hi], ['mr', mr]] as [string, Dict][])('%s locale', (_name, dict) => {
	const translated = new Map(flatten(dict).filter(([k]) => !k.startsWith('_meta')));

	it('has exactly the English keys', () => {
		expect([...translated.keys()].sort()).toEqual(english.map(([k]) => k).sort());
	});

	it('keeps every placeholder and leaves nothing in English', () => {
		for (const [key, text] of english) {
			expect(placeholders(translated.get(key)!), key).toEqual(placeholders(text));
			if (!SAME_AS_ENGLISH.has(key)) expect(translated.get(key), key).toMatch(/[\u0900-\u097F]/);
		}
	});
});
