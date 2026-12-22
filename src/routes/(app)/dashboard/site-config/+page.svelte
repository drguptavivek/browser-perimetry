<script lang="ts">
	/**
	 * Site-learned hill-of-vision tables awaiting supervisor approval, per docs/ARCHITECTURE.md's
	 * `GET/POST /api/site-config`. Admin has every supervisor permission (see the Roles section),
	 * so both roles can view and approve here. The response/request shape is server-owned and not
	 * yet built; `SiteConfigEntry` is this UI's best-effort reading of the doc.
	 */
	import { getUserContext } from '#lib/components/context.js';
	import { t as tt } from '#lib/i18n/index.js';
	import { showToast } from '#lib/components/toastStore.svelte.js';
	import BigButton from '#lib/components/BigButton.svelte';

	interface SiteConfigEntry {
		id: string;
		siteId: string;
		version: string;
		createdAt: string;
		status: 'proposed' | 'approved';
	}

	const { user } = getUserContext();
	const authorized = user?.role === 'supervisor' || user?.role === 'admin';

	let entries = $state<SiteConfigEntry[]>([]);
	let loading = $state(false);
	let loadError = $state<string | null>(null);
	let approving = $state<string | null>(null);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const res = await fetch('/api/site-config', { credentials: 'include' });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			entries = (await res.json()) as SiteConfigEntry[];
		} catch (err) {
			console.error('Failed to load site-config:', err);
			loadError = tt('op.siteConfig.loadError');
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (authorized) load();
	});

	async function approve(entry: SiteConfigEntry) {
		approving = entry.id;
		try {
			const res = await fetch('/api/site-config', {
				method: 'POST',
				credentials: 'include',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: entry.id, action: 'approve' })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			await load();
		} catch (err) {
			console.error('Failed to approve site-config:', err);
			showToast(tt('op.siteConfig.approveError'), 'error');
		} finally {
			approving = null;
		}
	}

	const proposed = $derived(entries.filter((e) => e.status === 'proposed'));
	const approved = $derived(entries.filter((e) => e.status === 'approved'));
</script>

<svelte:head>
	<title>{tt('op.siteConfig.title')} — {tt('op.appName')}</title>
</svelte:head>

<div class="stack">
	<h1>{tt('op.siteConfig.title')}</h1>

	{#if !authorized}
		<p class="message-banner error">{tt('op.dashboard.forbidden')}</p>
	{:else if loading}
		<p>{tt('common.loading')}</p>
	{:else if loadError}
		<p class="message-banner error">{loadError}</p>
	{:else}
		<section class="card">
			<h2>{tt('op.siteConfig.proposed')}</h2>
			{#if proposed.length === 0}
				<p class="muted">{tt('op.siteConfig.empty')}</p>
			{:else}
				<table>
					<thead>
						<tr>
							<th>{tt('op.dashboard.site')}</th>
							<th>{tt('op.siteConfig.version')}</th>
							<th>{tt('op.siteConfig.created')}</th>
							<th></th>
						</tr>
					</thead>
					<tbody>
						{#each proposed as e (e.id)}
							<tr>
								<td>{e.siteId}</td>
								<td>{e.version}</td>
								<td>{new Date(e.createdAt).toLocaleString()}</td>
								<td>
									<BigButton
										label={tt('op.siteConfig.approve')}
										onclick={() => approve(e)}
										testid="approve-site-config-{e.id}"
										disabled={approving === e.id}
									/>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>

		<section class="card">
			<h2>{tt('op.siteConfig.approved')}</h2>
			{#if approved.length === 0}
				<p class="muted">{tt('op.siteConfig.empty')}</p>
			{:else}
				<table>
					<thead>
						<tr>
							<th>{tt('op.dashboard.site')}</th>
							<th>{tt('op.siteConfig.version')}</th>
							<th>{tt('op.siteConfig.approved')}</th>
						</tr>
					</thead>
					<tbody>
						{#each approved as e (e.id)}
							<tr>
								<td>{e.siteId}</td>
								<td>{e.version}</td>
								<td>{new Date(e.createdAt).toLocaleString()}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
	{/if}
</div>
