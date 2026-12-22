/**
 * Every `data-testid` referenced by the e2e suite, in one place, copied verbatim from the
 * "Conventions" section of docs/ARCHITECTURE.md. Do not invent a selector that isn't listed there —
 * if a page needs one that doesn't exist yet, that's a gap to flag to whoever owns that route
 * (src/routes/**), not something to work around with a text/CSS selector here.
 */
export const testid = {
	loginUsername: 'login-username',
	loginPassword: 'login-password',
	loginSubmit: 'login-submit',

	homeSearch: 'home-search',
	homeRegister: 'home-register',

	patientUhid: 'patient-uhid',
	patientName: 'patient-name',
	patientAge: 'patient-age',
	patientSex: 'patient-sex',
	patientDate: 'patient-date',
	patientSave: 'patient-save',

	startTestOD: 'start-test-OD',
	startTestOS: 'start-test-OS',

	/** `check-item-<n>` — n is 1-based per the device-check step order shown on screen. */
	checkItem: (n: number) => `check-item-${n}`,
	checkDiagonal: 'check-diagonal',
	gammaSlider: 'gamma-slider',
	gammaNext: 'gamma-next',
	darkStepsOk: 'dark-steps-ok',
	angleOk: 'angle-ok',
	angleNotOk: 'angle-not-ok',
	ambientOk: 'ambient-ok',
	checkDone: 'check-done',

	calibrateDisplay: 'calibrate-display',
	fullscreenButton: 'fullscreen-button',
	displayCalibration: 'display-calibration',
	saveCalibration: 'save-calibration',
	displayLabel: 'display-label',
	rulerSlider: 'ruler-slider',
	calibrationRuler: 'calibration-ruler',
	savedDisplay: 'saved-display',

	testCanvas: 'test-canvas',
	testStart: 'test-start',
	grossRecovery: 'gross-recovery',

	resultTier: 'result-tier',
	resultNextEye: 'result-next-eye',
	resultFinish: 'result-finish',

	syncNow: 'sync-now',
	unsyncedCount: 'unsynced-count',
	syncConflictList: 'sync-conflict-list',
	syncConflict: 'sync-conflict',
	syncConflictRetry: 'sync-conflict-retry',
	syncError: 'sync-error'
} as const;

/** Builds `[data-testid="..."]`. */
export function tid(id: string): string {
	return `[data-testid="${id}"]`;
}
