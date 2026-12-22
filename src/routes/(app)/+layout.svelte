<script lang="ts">
	/**
	 * Shell for every authenticated screen: runs the client-side auth guard (no session -> /login),
	 * provides the signed-in user via context, and renders the persistent header (app name, user,
	 * locale switcher, sync status, unsynced count, sync-now). `+layout.ts` sets `ssr = false`
	 * because `currentUser()` reads Dexie, which only exists in the browser.
	 */
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { currentUser, logout } from '#lib/offline/auth.js';
	import { startAutoSync, syncNow, syncState } from '#lib/offline/sync.js';
	import { locale, setLocale, type Locale } from '#lib/i18n/index.js';
	import { t as tt } from '#lib/i18n/index.js';
	import { setUserContext, type UserContext } from '#lib/components/context.js';
	import Toast from '#lib/components/Toast.svelte';
	import { showToast } from '#lib/components/toastStore.svelte.js';
	import SyncConflicts from '#lib/components/SyncConflicts.svelte';

	let { children } = $props();

	const session: UserContext = $state({ user: null, offline: false });
	setUserContext(session);

	let checking = $state(true);
	let stopAutoSync: (() => void) | null = null;

	const LOCALES: { value: Locale; label: string }[] = [
		{ value: 'en', label: 'English' },
		{ value: 'hi', label: 'हिन्दी' },
		{ value: 'mr', label: 'मराठी' }
	];

	onMount(async () => {
		try {
			const result = await currentUser();
			if (!result) {
				await goto('/login');
				return;
			}
			session.user = result.user;
			session.offline = result.offline;
			syncState.update((state) => ({ ...state, authRequired: false, lastError: null }));
			stopAutoSync = startAutoSync();
		} catch (err) {
			// A transient failure (Dexie not ready, a request that threw) must not log the operator out: the
			// stored session, if any, keeps the app usable and the server re-checks on the next API call.
			console.error('Auth check failed:', err);
			const stored = await currentUser().catch(() => null);
			if (stored) {
				session.user = stored.user;
				session.offline = stored.offline;
				syncState.update((state) => ({ ...state, authRequired: false, lastError: null }));
			} else {
				await goto('/login');
			}
		} finally {
			checking = false;
		}
	});

	$effect(() => {
		if (!checking && session.user && $syncState.authRequired) void goto('/login');
	});

	onDestroy(() => {
		stopAutoSync?.();
	});

	async function handleLogout() {
		await logout();
		await goto('/login');
	}

	async function handleSyncNow() {
		try {
			await syncNow({ retryNow: true });
		} catch (err) {
			console.error('Manual sync failed:', err);
			showToast(tt('op.sync.error', { message: String(err) }), 'error');
		}
	}

	function handleLocaleChange(event: Event) {
		setLocale((event.currentTarget as HTMLSelectElement).value as Locale);
	}
</script>

{#if checking}
	<p class="loading-screen">{tt('common.loading')}</p>
{:else if session.user}
	<div class="app-shell">
		<header class="app-header no-print">
			<span class="app-name">{tt('op.appName')}</span>

			<label class="sr-only" for="locale-switcher">{tt('op.locale.label')}</label>
			<select id="locale-switcher" data-testid="locale-switcher" value={$locale} onchange={handleLocaleChange}>
				{#each LOCALES as l (l.value)}
					<option value={l.value}>{l.label}</option>
				{/each}
			</select>

			<div class="sync-status">
				<span class={['dot', { online: $syncState.online }]}></span>
				{$syncState.online ? tt('op.sync.online') : tt('op.sync.offline')}
				<span data-testid="unsynced-count">{$syncState.unsynced}</span>
			</div>

			<button
				class="secondary"
				data-testid="sync-now"
				disabled={$syncState.syncing}
				onclick={handleSyncNow}
			>
				{$syncState.syncing ? tt('op.sync.syncing') : tt('op.sync.now')}
			</button>

			<span class="app-user">{session.user.username}</span>
			<button class="secondary" data-testid="logout" onclick={handleLogout}>
				{tt('op.header.logout')}
			</button>
		</header>

		<main class="app-main">
			{@render children()}
			<SyncConflicts />
		</main>

		<Toast />
	</div>
{/if}

	<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
