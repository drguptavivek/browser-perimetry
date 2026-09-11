/**
 * The small amount of display identity that a browser can expose reliably enough to use as a
 * calibration hint.  `screenId` is deliberately optional: most browsers do not expose a stable
 * monitor identifier and this type must work on Safari, Firefox, Android and iPadOS as well.
 */
export interface DisplayFingerprint {
	width: number;
	height: number;
	availWidth: number;
	availHeight: number;
	dpr: number;
	orientation: 'portrait' | 'landscape' | 'square' | 'unknown';
	/** An optional identity supplied by a display API or browser implementation. */
	screenId?: string;
}

export interface CalibrationBoundsPx {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface CalibrationViewport {
	cssWidth: number;
	cssHeight: number;
	dpr: number;
}

/** A display calibration retained locally and reused until the display geometry changes. */
export interface DisplayCalibration {
	id: string;
	label: string;
	calibratedAt: string;
	/** The fixed physical reference used by this workflow: 15 cm. */
	rulerLengthMm: 150;
	pxPerMm: number;
	boundsPx: CalibrationBoundsPx;
	viewport: CalibrationViewport;
	screen: DisplayFingerprint;
}
