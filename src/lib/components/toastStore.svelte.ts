/** Tiny shared toast queue backing `Toast.svelte`. Call `showToast()` from anywhere; mount a
 * single `<Toast />` (the (app) layout does) to render whatever is queued. */

export interface ToastItem {
	id: number;
	message: string;
	variant: 'info' | 'success' | 'error';
}

let nextId = 1;
const toasts = $state<ToastItem[]>([]);

export function getToasts(): ToastItem[] {
	return toasts;
}

export function showToast(message: string, variant: ToastItem['variant'] = 'info', durationMs = 4000): void {
	const id = nextId++;
	toasts.push({ id, message, variant });
	setTimeout(() => {
		const i = toasts.findIndex((t) => t.id === id);
		if (i !== -1) toasts.splice(i, 1);
	}, durationMs);
}
