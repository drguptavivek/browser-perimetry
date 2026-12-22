<script lang="ts">
	/**
	 * Supervisor/admin, online-only dashboard. Fetches aggregates from `/api/dashboard/summary`
	 * (server-side aggregation per ARCHITECTURE.md) and renders them as plain tables plus small
	 * inline-SVG bar charts — no charting library.
	 *
	 * The exact response shape of `/api/dashboard/summary` is owned by the server team and not
	 * yet implemented; `DashboardSummary` below is this UI's best-effort contract from
	 * docs/ARCHITECTURE.md and every field is read defensively (`?? []`) so the page degrades
	 * gracefully rather than throwing once the real endpoint lands.
	 */
	import { syncState } from '#lib/offline/sync.js';
	import { getUserContext } from '#lib/components/context.js';
	import { t as tt } from '#lib/i18n/index.js';
	import BigButton from '#lib/components/BigButton.svelte';
	import type { Tier } from '#lib/psychophysics/types.js';

	interface VolumeRow {
		siteId: string;
		date: string;
		count: number;
	}
	interface TierRow {
		tier: Tier;
		count: number;
	}
	interface DeviceFailureRow {
		deviceId: string;
		label: string;
		failureRate: number;
	}
	interface DeviceCfRow {
		deviceId: string;
		label: string;
		siteId: string;
		meanCf: number;
	}
	interface DeviceTimingRow {
		deviceId: string;
		label: string;
		meanFrameIntervalMs: number;
		maxFrameIntervalMs: number;
	}
	interface DashboardSummary {
		volumesPerSitePerDay?: VolumeRow[];
		tierDistribution?: TierRow[];
		reliabilityRate?: { total: number; reliable: number };
		deviceCheckFailureRates?: DeviceFailureRow[];
		meanCfPerDevice?: DeviceCfRow[];
		frameTimingPerDevice?: DeviceTimingRow[];
	}

	const { user } = getUserContext();
	const authorized = user?.role === 'supervisor' || user?.role === 'admin';

	let siteId = $state('');
	let from = $state('');
	let to = $state('');

	let summary = $state<DashboardSummary | null>(null);
	let loading = $state(false);
	let loadError = $state<string | null>(null);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const params = new URLSearchParams();
			if (siteId) params.set('siteId', siteId);
			if (from) params.set('from', from);
			if (to) params.set('to', to);
			const res = await fetch(`/api/dashboard/summary?${params}`, { credentials: 'include' });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			summary = (await res.json()) as DashboardSummary;
		} catch (err) {
			console.error('Failed to load dashboard summary:', err);
			loadError = tt('op.dashboard.loadError');
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (authorized && $syncState.online) load();
	});

	function barWidthPct(value: number, max: number): number {
		return max > 0 ? Math.max(2, (value / max) * 100) : 0;
	}

	const maxVolume = $derived(Math.max(1, ...(summary?.volumesPerSitePerDay ?? []).map((r) => r.count)));
	const maxTier = $derived(Math.max(1, ...(summary?.tierDistribution ?? []).map((r) => r.count)));
	const maxFailure = $derived(Math.max(1, ...(summary?.deviceCheckFailureRates ?? []).map((r) => r.failureRate)));

	const reliabilityPct = $derived.by(() => {
		const r = summary?.reliabilityRate;
		return r && r.total > 0 ? (r.reliable / r.total) * 100 : 0;
	});

	/** Outlier when a device's mean C_f deviates from its own site's median by > 0.3 log10 units. */
	const cfWithOutliers = $derived.by(() => {
		const rows = summary?.meanCfPerDevice ?? [];
		const bySite = new Map<string, number[]>();
		for (const r of rows) {
			if (!bySite.has(r.siteId)) bySite.set(r.siteId, []);
			bySite.get(r.siteId)!.push(r.meanCf);
		}
		const medianOf = (values: number[]): number => {
			const sorted = [...values].sort((a, b) => a - b);
			const mid = Math.floor(sorted.length / 2);
			return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
		};
		const medianBySite = new Map<string, number>();
		for (const [site, values] of bySite) medianBySite.set(site, medianOf(values));
		return rows.map((r) => {
			const median = medianBySite.get(r.siteId) ?? r.meanCf;
			const deviation = median > 0 && r.meanCf > 0 ? Math.abs(Math.log10(r.meanCf / median)) : 0;
			return { ...r, outlier: deviation > 0.3 };
		});
	});
</script>

<svelte:head>
	<title>{tt('op.dashboard.title')} — {tt('op.appName')}</title>
</svelte:head>

<div class="stack">
	<h1>{tt('op.dashboard.title')}</h1>
	<nav class="row">
		<a href="/dashboard/users">{tt('op.dashboard.usersLink')}</a>
		<a href="/dashboard/exports">{tt('op.dashboard.exportsLink')}</a>
		<a href="/dashboard/site-config">{tt('op.dashboard.siteConfigLink')}</a>
	</nav>

	{#if !authorized}
		<p class="message-banner error">{tt('op.dashboard.forbidden')}</p>
	{:else if !$syncState.online}
		<p class="message-banner warn">{tt('op.dashboard.offlineOnly')}</p>
	{:else}
		<section class="card">
			<div class="row">
				<div class="field">
					<label for="dash-site">{tt('op.dashboard.site')}</label>
					<input id="dash-site" type="text" placeholder={tt('op.dashboard.allSites')} bind:value={siteId} />
				</div>
				<div class="field">
					<label for="dash-from">{tt('op.dashboard.from')}</label>
					<input id="dash-from" type="date" bind:value={from} />
				</div>
				<div class="field">
					<label for="dash-to">{tt('op.dashboard.to')}</label>
					<input id="dash-to" type="date" bind:value={to} />
				</div>
				<BigButton label={tt('op.dashboard.apply')} onclick={load} testid="dashboard-apply" />
			</div>
		</section>

		{#if loading}
			<p>{tt('op.dashboard.loading')}</p>
		{:else if loadError}
			<p class="message-banner error">{loadError}</p>
		{:else if summary}
			<section class="card">
				<h2>{tt('op.dashboard.volumes')}</h2>
				<div class="bar-chart">
					{#each summary.volumesPerSitePerDay ?? [] as row (row.siteId + row.date)}
						<div class="bar-row">
							<span class="bar-label">{row.siteId} &middot; {row.date}</span>
							<div class="bar-track">
								<div class="bar-fill" style="width: {barWidthPct(row.count, maxVolume)}%"></div>
							</div>
							<span class="bar-value">{row.count}</span>
						</div>
					{/each}
				</div>
			</section>

			<section class="card">
				<h2>{tt('op.dashboard.tierDistribution')}</h2>
				<div class="bar-chart">
					{#each summary.tierDistribution ?? [] as row (row.tier)}
						<div class="bar-row">
							<span class="bar-label">{row.tier}</span>
							<div class="bar-track">
								<div class="bar-fill tier-{row.tier}" style="width: {barWidthPct(row.count, maxTier)}%"></div>
							</div>
							<span class="bar-value">{row.count}</span>
						</div>
					{/each}
				</div>
			</section>

			<section class="card">
				<h2>{tt('op.dashboard.reliabilityRate')}</h2>
				<div class="bar-track">
					<div class="bar-fill" style="width: {reliabilityPct}%"></div>
				</div>
				<p class="muted">
					{reliabilityPct.toFixed(1)}% ({summary.reliabilityRate?.reliable ?? 0} / {summary.reliabilityRate?.total ?? 0})
				</p>
			</section>

			<section class="card">
				<h2>{tt('op.dashboard.deviceFailureRate')}</h2>
				<div class="bar-chart">
					{#each summary.deviceCheckFailureRates ?? [] as row (row.deviceId)}
						<div class="bar-row">
							<span class="bar-label">{row.label}</span>
							<div class="bar-track">
								<div class="bar-fill" style="width: {barWidthPct(row.failureRate, maxFailure)}%"></div>
							</div>
							<span class="bar-value">{(row.failureRate * 100).toFixed(0)}%</span>
						</div>
					{/each}
				</div>
			</section>

			<section class="card">
				<h2>{tt('op.dashboard.meanCf')}</h2>
				<table>
					<thead>
						<tr>
							<th>{tt('op.dashboard.device')}</th>
							<th>{tt('op.dashboard.site')}</th>
							<th>{tt('op.dashboard.meanCfColumn')}</th>
							<th></th>
						</tr>
					</thead>
					<tbody>
						{#each cfWithOutliers as row (row.deviceId)}
							<tr class={{ flagged: row.outlier }}>
								<td>{row.label}</td>
								<td>{row.siteId}</td>
								<td>{row.meanCf.toFixed(3)}</td>
								<td>{row.outlier ? tt('op.dashboard.outlier') : ''}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>

			<section class="card">
				<h2>{tt('op.dashboard.frameTiming')}</h2>
				<table>
					<thead>
						<tr>
							<th>{tt('op.dashboard.device')}</th>
							<th>{tt('op.dashboard.meanFrame')}</th>
							<th>{tt('op.dashboard.maxFrame')}</th>
						</tr>
					</thead>
					<tbody>
						{#each summary.frameTimingPerDevice ?? [] as row (row.deviceId)}
							<tr>
								<td>{row.label}</td>
								<td>{row.meanFrameIntervalMs.toFixed(1)}</td>
								<td>{row.maxFrameIntervalMs.toFixed(1)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	{/if}
</div>

<style>
	.flagged {
		background: #fdeceb;
	}

	.bar-chart {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.bar-row {
		display: grid;
		grid-template-columns: minmax(120px, 200px) 1fr 60px;
		align-items: center;
		gap: var(--space-2);
	}

	.bar-track {
		background: var(--color-surface-alt);
		border-radius: var(--radius);
		height: 20px;
		overflow: hidden;
	}

	.bar-fill {
		height: 100%;
		background: var(--color-primary);
	}

	.bar-value {
		text-align: right;
	}
</style>
