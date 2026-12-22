<script lang="ts">
	/** Builds signed-in download links to `/api/exports/[entity].csv|.parquet` per ARCHITECTURE.md. */
	import { t as tt } from '#lib/i18n/index.js';

	type Entity = 'test' | 'point_result' | 'presentation' | 'session_check' | 'device';
	const ENTITIES: Entity[] = ['test', 'point_result', 'presentation', 'session_check', 'device'];

	let entity = $state<Entity>('test');
	let siteId = $state('');
	let from = $state('');
	let to = $state('');

	function exportUrl(ext: 'csv' | 'parquet'): string {
		const params = new URLSearchParams();
		if (siteId) params.set('siteId', siteId);
		if (from) params.set('from', from);
		if (to) params.set('to', to);
		const qs = params.toString();
		return `/api/exports/${entity}.${ext}${qs ? `?${qs}` : ''}`;
	}
</script>

<svelte:head>
	<title>{tt('op.exports.title')} — {tt('op.appName')}</title>
</svelte:head>

<div class="stack">
	<h1>{tt('op.exports.title')}</h1>

	<section class="card">
		<div class="form-grid">
			<div class="field">
				<label for="export-entity">{tt('op.exports.entity')}</label>
				<select id="export-entity" data-testid="export-entity" bind:value={entity}>
					{#each ENTITIES as e (e)}
						<option value={e}>{tt(`op.exports.entity_${e}`)}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="export-site">{tt('op.dashboard.site')}</label>
				<input id="export-site" type="text" bind:value={siteId} />
			</div>
			<div class="field">
				<label for="export-from">{tt('op.dashboard.from')}</label>
				<input id="export-from" type="date" bind:value={from} />
			</div>
			<div class="field">
				<label for="export-to">{tt('op.dashboard.to')}</label>
				<input id="export-to" type="date" bind:value={to} />
			</div>
		</div>

		<div class="row">
			<a class="button-link" href={exportUrl('csv')} data-testid="export-csv">{tt('op.exports.csv')}</a>
			<a class="button-link" href={exportUrl('parquet')} data-testid="export-parquet">{tt('op.exports.parquet')}</a>
		</div>
	</section>
</div>

<style>
	.button-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--target);
		padding: 0 var(--space-4);
		border-radius: var(--radius);
		background: var(--color-primary);
		color: var(--color-primary-text);
		text-decoration: none;
		font-weight: 600;
	}
</style>
