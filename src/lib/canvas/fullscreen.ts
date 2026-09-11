/**
 * Fullscreen + pointer lock for the test canvas. iPadOS Safari has no Fullscreen API
 * (`document.fullscreenEnabled === false`) but behaves like one when launched as an installed
 * ("standalone") PWA, so that case is treated as the working equivalent of fullscreen rather than
 * as unavailable.
 */
export type FullscreenStatus = 'fullscreen' | 'lost' | 'unavailable';

export interface FullscreenController {
	readonly status: FullscreenStatus;
	/** Requests fullscreen (and best-effort pointer lock) on the target element. */
	request(): Promise<FullscreenStatus>;
	onChange(listener: (status: FullscreenStatus) => void): () => void;
	exit(): Promise<void>;
	/** Removes the document listener; the controller is unusable afterwards. */
	dispose(): void;
}

function isStandalonePwa(): boolean {
	const nav = navigator as Navigator & { standalone?: boolean };
	return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

export function fullscreenSupported(): boolean {
	return document.fullscreenEnabled === true || isStandalonePwa();
}

export function createFullscreenController(target: HTMLElement = document.documentElement): FullscreenController {
	const listeners = new Set<(status: FullscreenStatus) => void>();
	let status: FullscreenStatus = fullscreenSupported() ? 'lost' : 'unavailable';

	function notify(next: FullscreenStatus): void {
		if (next === status) return;
		status = next;
		for (const l of listeners) l(next);
	}

	function handleDomChange(): void {
		if (document.fullscreenElement) notify('fullscreen');
		else if (isStandalonePwa()) notify('fullscreen');
		else notify('lost');
	}

	document.addEventListener('fullscreenchange', handleDomChange);

	async function request(): Promise<FullscreenStatus> {
		if (!document.fullscreenEnabled) {
			notify(isStandalonePwa() ? 'fullscreen' : 'unavailable');
			return status;
		}
		try {
			await target.requestFullscreen();
			if (typeof target.requestPointerLock === 'function') {
				try {
					await target.requestPointerLock();
				} catch {
					/* pointer lock is best-effort; fullscreen still succeeded */
				}
			}
			notify('fullscreen');
		} catch {
			notify('lost');
		}
		return status;
	}

	async function exit(): Promise<void> {
		if (document.pointerLockElement) document.exitPointerLock();
		if (document.fullscreenElement) await document.exitFullscreen();
	}

	return {
		get status() {
			return status;
		},
		request,
		onChange(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		exit,
		dispose() {
			document.removeEventListener('fullscreenchange', handleDomChange);
			listeners.clear();
		}
	};
}
