<script lang="ts">
	/**
	 * Home: find a patient by UHID or name, register a new one (blocked once there are too many
	 * unsynced tests), and see this session's device-check status. Sync status/unsynced
	 * count/sync-now live in the (app) header and are visible on every screen including this one.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { canStartNewPatient, getKv, searchPatients } from '#lib/offline/store.js';
	import { t as tt } from '#lib/i18n/index.js';
	import BigButton from '#lib/components/BigButton.svelte';
	import PatientCard from '#lib/components/PatientCard.svelte';
	import type { PatientRecord } from '#lib/domain.js';

	interface LastSessionCheck {
		timestamp?: string;
		deviceLabel?: string;
	}

	let query = $state('');
	let results = $state<PatientRecord[]>([]);
	let searched = $state(false);
	let searching = $state(false);
	let searchError = $state<string | null>(null);
	let searchRequest = 0;
	let canRegister = $state(true);
	let lastSessionCheck = $state<LastSessionCheck | undefined>(undefined);

	onMount(async () => {
		try {
			canRegister = await canStartNewPatient();
		} catch (err) {
			console.error('canStartNewPatient() failed:', err);
		}
		try {
			lastSessionCheck = await getKv<LastSessionCheck>('lastSessionCheck');
		} catch (err) {
			console.error('getKv(lastSessionCheck) failed:', err);
		}
	});

	async function runSearch() {
		const q = query.trim();
		const requestId = ++searchRequest;
		searched = true;
		searchError = null;
		if (!q) {
			results = [];
			return;
		}
		searching = true;
		try {
			const next = await searchPatients(q);
			if (requestId === searchRequest) results = next;
		} catch (err) {
			console.error('searchPatients() failed:', err);
			if (requestId === searchRequest) {
				results = [];
				searchError = tt('op.home.searchError');
			}
		} finally {
			if (requestId === searchRequest) searching = false;
		}
	}

	function handleSearchKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			runSearch();
		}
	}

	function handleRegister() {
		if (!canRegister) return;
		goto('/patients/new');
	}
</script>

<svelte:head>
	<title>{tt('op.appName')}</title>
</svelte:head>

<div class="stack">
	<section class="card">
		<h2>{tt('op.home.searchLabel')}</h2>
		<div class="row">
			<input
				type="search"
				data-testid="home-search"
				placeholder={tt('op.home.searchPlaceholder')}
				bind:value={query}
				onkeydown={handleSearchKeydown}
			/>
			<BigButton label={tt('op.home.searchButton')} onclick={runSearch} testid="home-search-submit" />
		</div>

			{#if searched && !searching}
				{#if searchError}
					<p class="message-banner error" data-testid="home-search-error">{searchError}</p>
				{:else if results.length === 0}
				<p class="muted">{tt('op.home.noResults')}</p>
			{:else}
				<h3>{tt('op.home.resultsTitle')}</h3>
				<div class="stack">
					{#each results as p (p.id)}
						<PatientCard patient={p} href="/patients/{p.id}" testid="home-result-{p.uhid}" />
					{/each}
				</div>
			{/if}
		{/if}
	</section>

	<section class="card">
		<BigButton
			label={tt('op.home.register')}
			onclick={handleRegister}
			testid="home-register"
			disabled={!canRegister}
		/>
		{#if !canRegister}
			<p class="message-banner warn">{tt('op.home.registerBlocked')}</p>
		{/if}
	</section>

	<section class="card">
		<h2>{tt('op.home.deviceCheck')}</h2>
		{#if lastSessionCheck?.timestamp}
			<p>{new Date(lastSessionCheck.timestamp).toLocaleString()}</p>
		{:else}
			<p class="muted">{tt('op.home.deviceCheckNotDone')}</p>
		{/if}
	</section>
</div>
