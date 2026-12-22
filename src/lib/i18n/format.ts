/**
 * Pure dictionary lookup and `{param}` interpolation. No store or DOM access, so the engine
 * (`src/lib/psychophysics/`) and the PDF can render the English text from the same `en.json` as the UI.
 */
export type Dict = Record<string, unknown>;
export type Params = Record<string, string | number>;

/** One translatable sentence. `terms` are params whose values are themselves keys under `clinical.term`. */
export interface Message {
	key: string;
	params?: Params;
	terms?: Record<string, string>;
}

export function lookup(dict: Dict, key: string): string | undefined {
	let node: unknown = dict;
	for (const part of key.split('.')) {
		if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
		node = (node as Dict)[part];
	}
	return typeof node === 'string' ? node : undefined;
}

export function interpolate(text: string, params?: Params): string {
	if (!params) return text;
	return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

export function renderMessages(messages: readonly Message[], translate: (key: string, params?: Params) => string): string {
	return messages
		.map(({ key, params, terms = {} }) => {
			const words = Object.fromEntries(Object.entries(terms).map(([name, term]) => [name, translate(`clinical.term.${term}`)]));
			return translate(key, { ...params, ...words });
		})
		.join(' ');
}
