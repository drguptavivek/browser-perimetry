/**
 * Response capture: turns a key press, pointer-down, or touch-start into a single timestamped event.
 * This module only captures and timestamps — it has no notion of "inside a trial's response window";
 * the presenter decides whether a given response belongs to the outstanding trial or is spurious.
 */
export type ResponseInputSource = 'key' | 'pointer' | 'touch';

export interface InputResponse {
	tMs: number;
	source: ResponseInputSource;
}

export type InputListener = (response: InputResponse) => void;

/**
 * Keys that count as a patient response: any printable character (covers Space), Enter, and the
 * keys common Bluetooth clickers send (page/arrow keys). `keydown.repeat` is ignored so holding a
 * key down cannot generate a stream of responses. Escape and modifier keys are operator keys and
 * never count. Any mouse button, a touchpad press (a pointerdown) and a touch also count.
 */
function isResponseKey(e: KeyboardEvent): boolean {
	if (e.key.length === 1) return true;
	return (
		e.key === 'Enter' ||
		e.key === 'Spacebar' ||
		e.key === 'PageDown' ||
		e.key === 'PageUp' ||
		e.key === 'ArrowRight' ||
		e.key === 'ArrowLeft' ||
		e.key === 'ArrowUp' ||
		e.key === 'ArrowDown'
	);
}

/** Attaches key/pointer/touch listeners to the window and reports every qualifying response. */
export class ResponseCapture {
	private listening = false;

	private readonly onKeyDown = (e: KeyboardEvent): void => {
		if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !isResponseKey(e)) return;
		this.emit('key');
	};

	/** Clicks and taps on operator controls (pause / rest / fullscreen overlays) are not patient responses. */
	private static isOperatorControl(e: Event): boolean {
		const el = e.target as HTMLElement | null;
		return !!el?.closest?.('button, input, select, a, [data-operator]');
	}

	/** A finger produces both a touchstart and a pointerdown; only the first within a few ms counts. */
	private lastTouchMs = -Infinity;

	private readonly onPointerDown = (e: PointerEvent): void => {
		if (ResponseCapture.isOperatorControl(e)) return;
		if (e.pointerType === 'touch' || performance.now() - this.lastTouchMs < 50) return; // already counted by touchstart
		this.emit('pointer');
	};

	private readonly onTouchStart = (e: TouchEvent): void => {
		if (ResponseCapture.isOperatorControl(e)) return;
		this.lastTouchMs = performance.now();
		this.emit('touch');
	};

	constructor(private readonly listener: InputListener) {}

	private emit(source: ResponseInputSource): void {
		this.listener({ tMs: performance.now(), source });
	}

	start(): void {
		if (this.listening) return;
		this.listening = true;
		window.addEventListener('keydown', this.onKeyDown);
		window.addEventListener('pointerdown', this.onPointerDown);
		window.addEventListener('touchstart', this.onTouchStart, { passive: true });
	}

	stop(): void {
		if (!this.listening) return;
		this.listening = false;
		window.removeEventListener('keydown', this.onKeyDown);
		window.removeEventListener('pointerdown', this.onPointerDown);
		window.removeEventListener('touchstart', this.onTouchStart);
	}
}
