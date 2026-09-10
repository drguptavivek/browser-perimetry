/**
 * Patient-facing instruction audio. Fallback chain: a recorded clip for the current locale, then
 * `speechSynthesis` with a locale-matched voice, then an immediate resolve — the on-screen text for
 * every patient-facing key is always shown regardless, so this never blocks the session.
 */
import { get } from 'svelte/store';
import { locale, t } from './index';

const VOICE_LANG: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };

/** HEAD-check results are cached for the session; a clip's presence doesn't change mid-session. */
const existsCache = new Map<string, boolean>();

async function audioClipExists(url: string): Promise<boolean> {
	const cached = existsCache.get(url);
	if (cached !== undefined) return cached;
	let ok = false;
	try {
		const res = await fetch(url, { method: 'HEAD' });
		ok = res.ok;
	} catch {
		ok = false;
	}
	existsCache.set(url, ok);
	return ok;
}

function playClip(url: string): Promise<void> {
	return new Promise((resolve) => {
		const audio = new Audio(url);
		const done = (): void => resolve();
		audio.addEventListener('ended', done, { once: true });
		audio.addEventListener('error', done, { once: true });
		audio.play().catch(done);
	});
}

function speakWithSynthesis(text: string, lang: string): Promise<void> {
	return new Promise((resolve) => {
		if (typeof speechSynthesis === 'undefined') {
			resolve();
			return;
		}
		const utter = new SpeechSynthesisUtterance(text);
		utter.lang = lang;
		const voices = speechSynthesis.getVoices();
		const shortLang = lang.split('-')[0];
		utter.voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(shortLang)) ?? null;
		let settled = false;
		const done = (): void => {
			if (settled) return;
			settled = true;
			resolve();
		};
		utter.onend = done;
		utter.onerror = done;
		// Browsers without a usable voice can accept the utterance and never fire onend; the on-screen text
		// is always shown, so cap the wait: give up if speech has not started within 1.5 s, and never wait
		// longer than a generous reading time for the text.
		const maxMs = Math.min(20_000, 1500 + text.split(/\s+/).length * 450);
		setTimeout(() => {
			if (!speechSynthesis.speaking && !speechSynthesis.pending) done();
		}, 1500);
		setTimeout(done, maxMs);
		speechSynthesis.speak(utter);
	});
}

/** Plays the instruction audio for a patient-facing i18n key: recorded clip -> speech synthesis -> no-op. */
export async function speak(key: string): Promise<void> {
	const loc = get(locale);
	const url = `/audio/${loc}/${key}.mp3`;
	if (await audioClipExists(url)) {
		await playClip(url);
		return;
	}
	if (typeof speechSynthesis !== 'undefined') {
		await speakWithSynthesis(t(key), VOICE_LANG[loc] ?? 'en-IN');
	}
}
