<script lang="ts">
	/**
	 * Side-by-side comparison of two tests (?a=&b=), same eye only. Orders the pair by
	 * `startedAt` so "before"/"after" always means earlier/later regardless of query order.
	 */
	import { page } from '$app/state';
	import { getTestBundle } from '#lib/offline/store.js';
	import { t as tt } from '#lib/i18n/index.js';
	import PointMap from '#lib/components/PointMap.svelte';
	import ChangeMap from '#lib/components/ChangeMap.svelte';
	import TierBadge from '#lib/components/TierBadge.svelte';
	import { diffPoints, summarizeDiffs } from '#lib/components/compare.js';
	import type { TestBundle } from '#lib/domain.js';

	let bundleA = $state<TestBundle | null>(null);
	let bundleB = $state<TestBundle | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	async function loadOne(testId: string): Promise<TestBundle | null> {
		try {
			const local = await getTestBundle(testId);
			if (local) return local;
		} catch (err) {
			console.error('getTestBundle() failed:', err);
		}
		try {
			const res = await fetch(`/api/tests/${testId}`, { credentials: 'include' });
			if (res.ok) return (await res.json()) as TestBundle;
		} catch (err) {
			console.error('Fetch of /api/tests/{id} failed:', err);
		}
		return null;
	}

	$effect(() => {
		const a = page.url.searchParams.get('a');
		const b = page.url.searchParams.get('b');
		loading = true;
		loadError = null;
		bundleA = null;
		bundleB = null;
		if (!a || !b) {
			loadError = tt('op.report.notFound');
			loading = false;
			return;
		}
		Promise.all([loadOne(a), loadOne(b)]).then(([ba, bb]) => {
			bundleA = ba;
			bundleB = bb;
			if (!ba || !bb) loadError = tt('op.report.notFound');
			loading = false;
		});
	});

	const sameEye = $derived(bundleA && bundleB ? bundleA.test.eye === bundleB.test.eye : false);

	const ordered = $derived.by(() => {
		if (!bundleA || !bundleB || !sameEye) return null;
		return bundleA.test.startedAt <= bundleB.test.startedAt ? [bundleA, bundleB] : [bundleB, bundleA];
	});

	const diffs = $derived(ordered ? diffPoints(ordered[0].pointResults, ordered[1].pointResults) : []);
	const summary = $derived(summarizeDiffs(diffs));
</script>

<svelte:head>
	<title>{tt('op.compare.title')} — {tt('op.appName')}</title>
</svelte:head>

{#if loading}
	<p>{tt('op.compare.loading')}</p>
{:else if loadError}
	<p class="message-banner error">{loadError}</p>
{:else if !sameEye}
	<p class="message-banner error">{tt('op.compare.eyeMismatch')}</p>
{:else if ordered}
	{const [before, after] = $derived(ordered)}
	<div class="stack" data-testid="compare-root">
		<h1>{tt('op.compare.title')}</h1>

		<div class="grid-2">
			<section class="card">
				<h2>{tt('op.compare.before')} &middot; {before.test.testDate}</h2>
				<TierBadge tier={before.test.tier} />
				<PointMap
					eye={before.test.eye}
					points={before.pointResults}
					gridVariant={before.test.gridVariant}
					omitted={before.test.omittedPoints}
					blindSpotXy={before.test.blindSpotXy}
					blindSpotStatus={before.test.blindSpotStatus}
				/>
			</section>
			<section class="card">
				<h2>{tt('op.compare.after')} &middot; {after.test.testDate}</h2>
				<TierBadge tier={after.test.tier} />
				<PointMap
					eye={after.test.eye}
					points={after.pointResults}
					gridVariant={after.test.gridVariant}
					omitted={after.test.omittedPoints}
					blindSpotXy={after.test.blindSpotXy}
					blindSpotStatus={after.test.blindSpotStatus}
				/>
			</section>
		</div>

		<section class="card">
			<h2>{tt('op.compare.summary')}</h2>
			<ChangeMap eye={before.test.eye} before={before.pointResults} after={after.pointResults} />
			<ul class="compare-summary">
				<li>{tt('op.compare.improved')}: {summary.improved}</li>
				<li>{tt('op.compare.same')}: {summary.same}</li>
				<li>{tt('op.compare.worse')}: {summary.worse}</li>
				<li>{tt('op.compare.newAbsolute')}: {summary.new_absolute}</li>
			</ul>
			{#if before.test.tier !== after.test.tier}
				<p><strong>{tt('op.compare.tierChange')}:</strong> {before.test.tier} &rarr; {after.test.tier}</p>
			{/if}
		</section>
	</div>
{/if}

<style>
	.compare-summary {
		display: flex;
		gap: var(--space-4);
		flex-wrap: wrap;
		font-weight: 600;
	}
</style>
