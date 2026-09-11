/**
 * Shared types for the psychophysics package. Pure TypeScript, no DOM.
 * All angles in degrees, all times in milliseconds, all contrasts as Weber contrast C = dL / L_bg.
 */

export type Eye = 'OD' | 'OS';

/** Grid point in the right-eye (OD) frame: +x temporal, +y superior. */
export interface GridPoint {
	id: string;
	x: number;
	y: number;
}

/** Grid point positioned for a specific eye, in screen-visual-field coordinates (+x right, +y up). */
export interface EyePoint extends GridPoint {
	eccentricity: number;
	quadrant: Quadrant;
	hemifield: Hemifield;
}

export type Quadrant = 'UL' | 'UR' | 'LL' | 'LR';
export type Hemifield = 'upper' | 'lower';

export type PresentationKind =
	| 'demo'
	| 'anchor'
	| 'blindspot'
	| 'stimulus'
	| 'fixation_check'
	| 'fp_catch'
	| 'fn_check'
	| 'gross_check'
	| 'pause'
	| 'resume'
	| 'instruction_replay';

export type ClassificationPass = 'screen1' | 'screen2' | 'screen3' | 'cmax' | null;

export type ResponseSource = 'key' | 'pointer' | 'touch' | 'simulated';

/** A trial the runner asks the presenter to show. contrast === null means blank (false-positive catch). */
export interface Trial {
	seq: number;
	kind: PresentationKind;
	pointId: string | null;
	xDeg: number;
	yDeg: number;
	contrast: number | null;
	/** Stimulus diameter in degrees (0.43 = Goldmann III equivalent; 1.72 = size V equivalent, gross check only). */
	sizeDeg: number;
	/** Response window from onset, ms. */
	windowMs: number;
	isiMs: number;
	passNumber: number;
	classificationPass: ClassificationPass;
}

/** What the presenter measured while showing a trial. */
export interface TrialOutcome {
	onsetMs: number;
	offsetMs: number;
	framesShown: number;
	frameIntervalMeanMs: number;
	frameIntervalMaxMs: number;
	/** Response latency from onset, or null if no response inside the window. */
	responseMs: number | null;
	responseSource: ResponseSource | null;
	xPx: number | null;
	yPx: number | null;
	rgbRendered: [number, number, number] | null;
}

/** One telemetry row, stored verbatim and synced. Mirrors the `presentation` table. */
export interface PresentationRecord extends Trial, TrialOutcome {}

export interface SpuriousResponse {
	timestampMs: number;
	responseSource: ResponseSource;
}

export type PointClassification = 'normal' | 'relative' | 'absolute' | 'untested';
export type Confidence = 'normal' | 'low';

export interface PointResult {
	pointId: string;
	classification: PointClassification;
	confidence: Confidence;
	presentationsCount: number;
}

export type Tier = 'RED' | 'AMBER' | 'GREEN' | 'RETEST';

export type AnchorStatus = 'ok' | 'high' | 'unreliable' | 'floor';
export type BlindSpotStatus = 'mapped' | 'not_found';
export type GridVariant = '24-2' | '24-2-reduced' | '24-2C' | '24-2C-reduced' | '24-2-custom-central' | '24-2-custom-central-reduced';
export type AbortReason = 'demo_failed' | 'operator' | 'fullscreen_lost' | 'geometry_changed' | 'gross_recheck' | 'error';
/** Outcome of the gross field check that runs after a failed demonstration. */
export type GrossFieldStatus = 'severe_loss' | 'task_not_understood' | 'no_signal';

export interface ReliabilityCounts {
	flCount: number;
	flTotal: number;
	fpCount: number;
	fpTotal: number;
	fnCount: number;
	fnTotal: number;
}

export interface ReliabilityResult extends ReliabilityCounts {
	reliable: boolean;
	pauses: number;
	/** Reasons reliability failed; empty when reliable. */
	reasons: ('fixation_losses' | 'false_positives' | 'false_negatives' | 'too_many_pauses' | 'incomplete_test' | 'anchor_unreliable' | 'insufficient_catch_trials')[];
}

export interface Cluster {
	hemifield: Hemifield;
	pointIds: string[];
}

export interface TestResult {
	eye: Eye;
	gridVariant: GridVariant;
	omittedPoints: string[];
	cF: number;
	anchorStatus: AnchorStatus;
	anchorPresentations: number;
	blindSpotXY: { x: number; y: number };
	blindSpotStatus: BlindSpotStatus;
	rangeLimited: boolean;
	reliability: ReliabilityResult;
	points: PointResult[];
	clusters: Cluster[];
	nonNormalCount: number;
	absoluteCount: number;
	tier: Tier;
	abortReason: AbortReason | null;
	grossField: GrossFieldStatus | null;
	configVersion: string;
}
