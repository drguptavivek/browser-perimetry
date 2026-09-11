import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = vi.hoisted(() => ({
	get: vi.fn(),
	set: vi.fn()
}));

vi.mock('../offline/store', () => ({
	getKv: kv.get,
	setKv: kv.set
}));

import {
	DISPLAY_PROFILES_KEY,
	currentDisplayFingerprint,
	detectDisplayFingerprint,
	findMatchingProfile,
	loadDisplayProfiles,
	sameDisplay,
	saveDisplayProfile
} from './profiles';
import type { DisplayCalibration, DisplayFingerprint } from './types';

const fingerprint: DisplayFingerprint = {
	width: 1920,
	height: 1080,
	availWidth: 1920,
	availHeight: 1040,
	dpr: 1,
	orientation: 'landscape'
};

function profile(overrides: Partial<DisplayCalibration> = {}): DisplayCalibration {
	return {
		id: 'display-a',
		label: 'Clinic monitor',
		calibratedAt: '2026-09-11T00:00:00.000Z',
		rulerLengthMm: 150,
		pxPerMm: 8,
		boundsPx: { left: 10, top: 10, right: 1910, bottom: 1070 },
		viewport: { cssWidth: 1920, cssHeight: 1080, dpr: 1 },
		screen: fingerprint,
		...overrides
	};
}

describe('display calibration profiles', () => {
	beforeEach(() => {
		kv.get.mockReset();
		kv.set.mockReset();
		kv.get.mockResolvedValue(undefined);
		kv.set.mockResolvedValue(undefined);
	});

	it('loads only valid profiles and treats missing storage as empty', async () => {
		kv.get.mockResolvedValue([profile(), { id: 'broken' }, null, 'old-format']);
		expect(await loadDisplayProfiles()).toEqual([profile()]);
		kv.get.mockResolvedValue(undefined);
		expect(await loadDisplayProfiles()).toEqual([]);
	});

	it('treats IndexedDB loss or failure as an empty profile list', async () => {
		kv.get.mockRejectedValue(new Error('storage unavailable'));
		expect(await loadDisplayProfiles()).toEqual([]);
	});

	it('matches one display conservatively and rejects ambiguous resolution matches', () => {
		expect(sameDisplay(profile(), fingerprint)).toBe(true);
		expect(findMatchingProfile([profile()], fingerprint)?.id).toBe('display-a');
		expect(findMatchingProfile([profile(), profile({ id: 'display-b', label: 'Second monitor' })], fingerprint)).toBeUndefined();
	});

	it('uses an observed screen id to disambiguate displays with equal resolution', () => {
		const first = profile({ screen: { ...fingerprint, screenId: 'monitor-1' } });
		const second = profile({ id: 'display-b', screen: { ...fingerprint, screenId: 'monitor-2' } });
		expect(findMatchingProfile([first, second], { ...fingerprint, screenId: 'monitor-2' })?.id).toBe('display-b');
		expect(findMatchingProfile([first, second], { ...fingerprint, screenId: 'unknown' })).toBeUndefined();
		expect(sameDisplay(first, fingerprint)).toBe(false);
	});

	it('replaces a profile by id and persists under the shared browser key', async () => {
		kv.get.mockResolvedValue([profile()]);
		const replacement = profile({ label: 'Updated monitor', pxPerMm: 7.5 });
		expect(await saveDisplayProfile(replacement)).toEqual(replacement);
		expect(kv.set).toHaveBeenCalledWith(DISPLAY_PROFILES_KEY, [replacement]);
	});

	it('rejects malformed profiles instead of persisting unsafe geometry', async () => {
		await expect(saveDisplayProfile(profile({ pxPerMm: Number.NaN }))).rejects.toThrow('Invalid display calibration');
		expect(kv.set).not.toHaveBeenCalled();
	});
	it('saves a currently detected hint and clears it after the screen signature changes', async () => {
		const screen = { ...fingerprint, orientation: { type: 'landscape-primary' } };
		vi.stubGlobal('window', { screen, devicePixelRatio: 1, getScreenDetails: async () => ({ currentScreen: { label: 'External', left: 1920, top: 0, width: 1920, height: 1080 } }) });
		try {
			const detected = await detectDisplayFingerprint();
			expect(detected.screenId).toContain('External');
			const saved = await saveDisplayProfile(profile({ screen: currentDisplayFingerprint() }));
			expect(saved.screen.screenId).toBe(detected.screenId);
			screen.width = 1280;
			const changed = currentDisplayFingerprint();
			expect(changed.screenId).toBeUndefined();
			expect(sameDisplay(saved, changed)).toBe(false);
		} finally { vi.unstubAllGlobals(); }
	});
});
