<script lang="ts">
	/** Renders the shared toast queue (see `toastStore.svelte.ts`). Mount once, near the app root. */
	import { getToasts } from './toastStore.svelte';

	const toasts = getToasts();
</script>

<div class="toast-stack no-print" aria-live="polite">
	{#each toasts as t (t.id)}
		<div class="toast {t.variant}" role="status">{t.message}</div>
	{/each}
</div>
