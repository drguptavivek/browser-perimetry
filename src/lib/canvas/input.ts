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
 * key down cannot generate a stream of responses.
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
		if (e.repeat || !isResponseKey(e)) return;
		this.emit('key');
	};

	private readonly onPointerDown = (): void => {
		this.emit('pointer');
	};

	private readonly onTouchStart = (): void => {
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
