<script lang="ts">
	/**
	 * Full-screen report for one test: reads the bundle from the offline store first (works for
	 * locally-run tests with no connection) and falls back to the server for tests run elsewhere.
	 */
	import { page } from '$app/state';
	import { getPatient, getTestBundle } from '$lib/offline/store';
	import { syncState } from '$lib/offline/sync';
	import { tt } from '$lib/components/opStrings';
	import PointMap from '$lib/components/PointMap.svelte';
	import ReliabilityTable from '$lib/components/ReliabilityTable.svelte';
	import TierBadge from '$lib/components/TierBadge.svelte';
	import type { PatientRecord, TestBundle } from '$lib/domain';

	let bundle = $state<TestBundle | null>(null);
	let patient = $state<PatientRecord | undefined>(undefined);
	let loading = $state(true);
	let notFound = $state(false);

	async function loadBundle(testId: string): Promise<TestBundle | null> {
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
		const testId = page.params.testId;
		if (!testId) return;
		loading = true;
		notFound = false;
		bundle = null;
		patient = undefined;
		loadBundle(testId).then(async (b) => {
			bundle = b;
			notFound = !b;
			if (b) {
				try {
					patient = await getPatient(b.test.patientId);
				} catch (err) {
					console.error('getPatient() failed:', err);
				}
			}
			loading = false;
		});
	});

	function handlePrint() {
		window.print();
	}

	function handlePdfClick(event: MouseEvent) {
		if (!$syncState.online) event.preventDefault();
	}
</script>

<svelte:head>
	<title>{tt('op.report.title')} — {tt('op.appName')}</title>
</svelte:head>

{#if loading}
	<p>{tt('op.report.loading')}</p>
{:else if notFound || !bundle}
	<p class="message-banner error">{tt('op.report.notFound')}</p>
{:else}
	{@const test = bundle.test}
	<div class="stack" data-testid="report-root">
		<header class="report-header">
			<div>
				<h1>{tt('op.report.title')}</h1>
				{#if patient}
					<p class="muted">
						{patient.name} &middot; {tt('op.patient.uhid')}: {patient.uhid} &middot; {patient.age} yr &middot; {patient.sex}
					</p>
				{/if}
				<p class="muted">{test.eye} &middot; {test.testDate}</p>
			</div>
			<div class="row no-print">
				<button class="secondary" onclick={handlePrint}>{tt('op.report.print')}</button>
				<a
					class="secondary button-link"
					class:disabled={!$syncState.online}
					aria-disabled={!$syncState.online}
					tabindex={$syncState.online ? 0 : -1}
					href="/api/reports/{test.id}.pdf"
					data-testid="report-download-pdf"
					onclick={handlePdfClick}
				>
					{tt('op.report.downloadPdf')}
					{#if !$syncState.online}<span class="muted">({tt('op.report.pdfOfflineHint')})</span>{/if}
				</a>
			</div>
		</header>

		<TierBadge tier={test.tier} testid="report-tier" />

		<section class="card">
			<PointMap
				eye={test.eye}
				points={bundle.pointResults}
				gridVariant={test.gridVariant}
				omitted={test.omittedPoints}
				blindSpotXy={test.blindSpotXy}
			/>
		</section>

		<section class="card">
			<h2>{tt('op.report.reliability')}</h2>
			<ReliabilityTable
				counts={{
					flCount: test.flCount,
					flTotal: test.flTotal,
					fpCount: test.fpCount,
					fpTotal: test.fpTotal,
					fnCount: test.fnCount,
					fnTotal: test.fnTotal
				}}
				reliable={test.reliable}
				pauses={test.pauses}
			/>
		</section>

		<section class="card grid-2">
			<div>
				<h3>{tt('op.report.anchor')}</h3>
				<p>C_f: {test.cF.toFixed(2)} &middot; {test.anchorStatus} &middot; {test.anchorPresentations} presentations</p>
			</div>
			<div>
				<h3>{tt('op.report.blindSpot')}</h3>
				<p>
					{test.blindSpotStatus} at ({test.blindSpotXy.x.toFixed(1)}&deg;, {test.blindSpotXy.y.toFixed(1)}&deg;)
				</p>
			</div>
			<div>
				<h3>{tt('op.report.gridVariant')}</h3>
				<p>
					{test.gridVariant}
					{#if test.rangeLimited}&middot; {tt('op.report.rangeLimited')}{/if}
				</p>
				{#if test.abortReason === 'demo_failed'}
					<p class="warning" data-testid="report-gross-field">Demonstration not completed. Gross field check: {test.grossField ?? 'not run'}.</p>
				{/if}
				<p class="muted">
					{tt('op.report.omitted')}: {test.omittedPoints.length ? test.omittedPoints.join(', ') : tt('op.report.omittedNone')}
				</p>
			</div>
			<div>
				<h3>{tt('op.report.fullscreen')}</h3>
				<p>{test.fullscreenStatus}</p>
			</div>
		</section>

		<section class="card">
			<h3>{tt('op.report.meta')}</h3>
			<p class="muted">
				config {test.configVersion} &middot; app {test.appVersion} &middot; duration {test.durationS.toFixed(0)}s
			</p>
		</section>

		<p class="report-disclaimer">{tt('op.report.disclaimer')}</p>
	</div>
{/if}

<style>
	.report-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.button-link {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		text-decoration: none;
	}

	.button-link.disabled {
		pointer-events: none;
		opacity: 0.5;
	}
</style>
