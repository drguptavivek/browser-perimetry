import { ulid } from 'ulid';
import { getKv, setKv } from '../offline/store';
import type {
	CalibrationBoundsPx,
	CalibrationViewport,
	DisplayCalibration,
	DisplayFingerprint
} from './types';

export const DISPLAY_PROFILES_KEY = 'displayCalibrationProfiles';

// This is a runtime hint only. It is intentionally not persisted as a hardware identifier. A page
// reload can repopulate it through refreshDisplayFingerprint() when permission is already granted.
let cachedScreenId: string | undefined;
let cachedScreenSignature: string | undefined;

function finitePositive(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function validOrientation(value: unknown): value is DisplayFingerprint['orientation'] {
	return value === 'portrait' || value === 'landscape' || value === 'square' || value === 'unknown';
}

function validFingerprint(value: unknown): value is DisplayFingerprint {
	if (!value || typeof value !== 'object') return false;
	const screen = value as Partial<DisplayFingerprint>;
	return (
		finitePositive(screen.width) &&
		finitePositive(screen.height) &&
		finitePositive(screen.availWidth) &&
		finitePositive(screen.availHeight) &&
		finitePositive(screen.dpr) &&
		validOrientation(screen.orientation) &&
		(screen.screenId === undefined || (typeof screen.screenId === 'string' && screen.screenId.length > 0))
	);
}

function validViewport(value: unknown): value is CalibrationViewport {
	if (!value || typeof value !== 'object') return false;
	const viewport = value as Partial<CalibrationViewport>;
	return finitePositive(viewport.cssWidth) && finitePositive(viewport.cssHeight) && finitePositive(viewport.dpr);
}

function validBounds(value: unknown, viewport: CalibrationViewport): value is CalibrationBoundsPx {
	if (!value || typeof value !== 'object') return false;
	const bounds = value as Partial<CalibrationBoundsPx>;
	return (
		typeof bounds.left === 'number' &&
		typeof bounds.top === 'number' &&
		typeof bounds.right === 'number' &&
		typeof bounds.bottom === 'number' &&
		Object.values(bounds).every((n) => typeof n === 'number' && Number.isFinite(n)) &&
		bounds.left >= 0 &&
		bounds.top >= 0 &&
		bounds.right <= viewport.cssWidth &&
		bounds.bottom <= viewport.cssHeight &&
		bounds.right > bounds.left &&
		bounds.bottom > bounds.top
	);
}

function validProfile(value: unknown): value is DisplayCalibration {
	if (!value || typeof value !== 'object') return false;
	const profile = value as Partial<DisplayCalibration>;
	return (
		typeof profile.id === 'string' &&
		profile.id.length > 0 &&
		typeof profile.label === 'string' &&
		profile.label.trim().length > 0 &&
		typeof profile.calibratedAt === 'string' &&
		profile.calibratedAt.length > 0 &&
		profile.rulerLengthMm === 150 &&
		finitePositive(profile.pxPerMm) &&
		validViewport(profile.viewport) &&
		validBounds(profile.boundsPx, profile.viewport) &&
		validFingerprint(profile.screen)
	);
}

function copyProfile(profile: DisplayCalibration): DisplayCalibration {
	return {
		...profile,
		boundsPx: { ...profile.boundsPx },
		viewport: { ...profile.viewport },
		screen: { ...profile.screen }
	};
}

/**
 * Read the current display using synchronous, widely implemented screen properties. Window
 * Management is permission controlled and asynchronous, so this basic path deliberately does not
 * request it or claim to identify a physical monitor. A future caller may add an observed
 * `screenId` from a permission-granted API before matching.
 */
export function currentDisplayFingerprint(): DisplayFingerprint {
	if (typeof window === 'undefined' || typeof window.screen === 'undefined') {
		return {
			width: 0,
			height: 0,
			availWidth: 0,
			availHeight: 0,
			dpr: 0,
			orientation: 'unknown'
		};
	}

	const screen = window.screen;
	const orientationType = screen.orientation?.type ?? '';
	const orientation = orientationType.startsWith('portrait')
		? 'portrait'
		: orientationType.startsWith('landscape')
			? 'landscape'
			: screen.width === screen.height
				? 'square'
				: screen.width > screen.height
					? 'landscape'
					: 'portrait';
	const dpr = Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
	const signature = [screen.width, screen.height, screen.availWidth, screen.availHeight, dpr, orientation].join('|');
	if (cachedScreenSignature !== undefined && cachedScreenSignature !== signature) cachedScreenId = undefined;
	cachedScreenSignature = signature;
	return {
		width: screen.width,
		height: screen.height,
		availWidth: screen.availWidth,
		availHeight: screen.availHeight,
		dpr,
		orientation,
		screenId: cachedScreenId
	};
}

type ScreenDetailsLike = {
	currentScreen?: {
		label?: string;
		left?: number;
		top?: number;
		width?: number;
		height?: number;
		devicePixelRatio?: number;
	};
	addEventListener?: (type: string, listener: () => void) => void;
};

let cachedScreenDetails: ScreenDetailsLike | undefined;
let screenDetailsObserved = false;

function screenHint(screen: ScreenDetailsLike['currentScreen']): string | undefined {
	if (!screen) return undefined;
	const parts = [screen.label, screen.left, screen.top, screen.width, screen.height, screen.devicePixelRatio]
		.map((part) => (part === undefined ? '' : String(part)));
	return parts.some(Boolean) ? parts.join('|') : undefined;
}

/**
 * Optionally enrich the basic fingerprint after an operator explicitly clicks a display-detection
 * control. The Window Management API is permission controlled and not available on every platform;
 * failure simply returns the basic fingerprint and never interrupts calibration.
 */
export async function detectDisplayFingerprint(): Promise<DisplayFingerprint> {
	const basic = currentDisplayFingerprint();
	if (typeof window === 'undefined') return basic;
	const candidate = window as Window & { getScreenDetails?: () => Promise<ScreenDetailsLike> };
	if (typeof candidate.getScreenDetails !== 'function') return basic;
	try {
		const details = await candidate.getScreenDetails();
		cachedScreenDetails = details;
		const updateCurrentScreen = () => {
			cachedScreenId = screenHint(cachedScreenDetails?.currentScreen);
		};
		if (!screenDetailsObserved) {
			details.addEventListener?.('currentscreenchange', updateCurrentScreen);
			details.addEventListener?.('screenschange', updateCurrentScreen);
			screenDetailsObserved = true;
		}
		const current = details.currentScreen;
		if (!current) {
			cachedScreenId = undefined;
			return { ...basic, screenId: undefined };
		}
		const screenId = screenHint(current);
		cachedScreenId = screenId;
		return screenId ? { ...basic, screenId } : basic;
	} catch {
		return basic;
	}
}

/**
 * Refresh an observed display hint after reload only when the browser reports that permission was
 * already granted. This never opens a permission prompt; callers may use detectDisplayFingerprint()
 * from an explicit button when permission is not yet granted.
 */
export async function refreshDisplayFingerprint(): Promise<DisplayFingerprint> {
	if (typeof navigator === 'undefined' || !navigator.permissions?.query) return currentDisplayFingerprint();
	try {
		const status = await navigator.permissions.query({ name: 'window-management' as PermissionName });
		return status.state === 'granted' ? detectDisplayFingerprint() : currentDisplayFingerprint();
	} catch {
		return currentDisplayFingerprint();
	}
}

function screenOf(value: DisplayCalibration | DisplayFingerprint): DisplayFingerprint {
	return 'screen' in value ? value.screen : value;
}

/**
 * Return true when a saved profile is a safe candidate for the current display. All geometry
 * metrics must match. If either side carries an observed Window Management hint, both hints must
 * be present and equal; a missing hint therefore falls back to the explicit Change display path.
 */
export function sameDisplay(
	left: DisplayCalibration | DisplayFingerprint,
	right: DisplayCalibration | DisplayFingerprint
): boolean {
	const a = screenOf(left);
	const b = screenOf(right);
	if (!validFingerprint(a) || !validFingerprint(b)) return false;
	return (
		a.screenId === b.screenId &&
		a.width === b.width &&
		a.height === b.height &&
		a.availWidth === b.availWidth &&
		a.availHeight === b.availHeight &&
		a.dpr === b.dpr &&
		a.orientation === b.orientation
	);
}

/** Load valid profiles; malformed or evicted browser storage is treated as empty storage. */
export async function loadDisplayProfiles(): Promise<DisplayCalibration[]> {
	try {
		const stored = await getKv<unknown>(DISPLAY_PROFILES_KEY);
		if (!Array.isArray(stored)) return [];
		return stored.filter(validProfile).map(copyProfile);
	} catch {
		return [];
	}
}

/** Persist one named calibration, replacing a profile with the same id. */
export async function saveDisplayProfile(profile: DisplayCalibration): Promise<DisplayCalibration> {
	if (!validProfile(profile)) throw new Error('Invalid display calibration');
	const saved = copyProfile(profile);
	const profiles = await loadDisplayProfiles();
	const next = [...profiles.filter((candidate) => candidate.id !== saved.id), saved];
	await setKv(DISPLAY_PROFILES_KEY, next);
	return saved;
}

/** Construct an id for a new profile without implying hardware identity. */
export function newDisplayProfileId(): string {
	return `display-${ulid()}`;
}

/**
 * Find a reusable profile. If resolution is the only available identity and more than one profile
 * matches, return undefined so the operator can use the explicit Change display path.
 */
export function findMatchingProfile(
	profiles: readonly DisplayCalibration[],
	fingerprint: DisplayFingerprint
): DisplayCalibration | undefined {
	if (!validFingerprint(fingerprint)) return undefined;
	const candidates = profiles.filter((profile) => sameDisplay(profile, fingerprint));
	return candidates.length === 1 ? copyProfile(candidates[0]) : undefined;
}

export function isDisplayCalibration(value: unknown): value is DisplayCalibration {
	return validProfile(value);
}
