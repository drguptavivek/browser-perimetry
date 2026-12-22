/**
 * English text for engine messages, read from the same `en.json` the UI translates from, so the PDF and the
 * English screen can never drift apart. Pure: no store, DOM or locale state.
 */
import en from '../i18n/en.json';
import { interpolate, lookup, renderMessages, type Message } from '../i18n/format';

export type { Message };

export function englishText(messages: readonly Message[]): string {
	return renderMessages(messages, (key, params) => interpolate(lookup(en, key) ?? key, params));
}
