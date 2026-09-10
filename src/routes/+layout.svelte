<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';

	let { children } = $props();

	onMount(() => {
		if (!browser) return;
		// The PWA plugin (vite-plugin-pwa) is configured by another agent; guard against it not
		// being wired up yet (or the SW being unsupported) so a missing/failed registration never
		// breaks the app shell.
		(async () => {
			try {
				// @ts-ignore - virtual module supplied by vite-plugin-pwa at build time
				const { registerSW } = await import('virtual:pwa-register');
				registerSW({ immediate: true });
			} catch (err) {
				console.error('Service worker registration skipped:', err);
			}
		})();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
