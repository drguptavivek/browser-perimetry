<script lang="ts">
	import { t, tMessages } from '#lib/i18n/index.js';
	/**
	 * Full-screen report for one test: reads the bundle from the offline store first (works for
	 * locally-run tests with no connection) and falls back to the server for tests run elsewhere.
	 */
	import { page } from '$app/state';
	import { getPatient, getTestBundle } from '#lib/offline/store.js';
	import { syncState } from '#lib/offline/sync.js';
	import PointMap from '#lib/components/PointMap.svelte';
	import MapLegend from '#lib/components/MapLegend.svelte';
	import FieldSummary, { type FieldSummaryResult } from '#lib/components/FieldSummary.svelte';
	import ReliabilityTable from '#lib/components/ReliabilityTable.svelte';
	import TierBadge from '#lib/components/TierBadge.svelte';
	import { assessTestReliability, findClusters } from '#lib/psychophysics/classification.js';
	import { blindSpotAdjacentIds, gridForVariant } from '#lib/psychophysics/grid.js';
	import { grossCheckPoints, screeningLevelsFromPresentations } from '#lib/psychophysics/indices.js';
	import { interpretField } from '#lib/psychophysics/interpretation.js';
	import type { PatientRecord, TestBundle } from '#lib/domain.js';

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

	let mapMode = $state<'symbols' | 'numbers'>('symbols');

	/** Recomputed from the bundle rather than read off `TestRecord`: clusters and reliability reasons
	 * are not persisted on the stored record (only the derived counts are), so reprocessing them from
	 * the same pure functions the live test used keeps this view consistent with a reprocessed report. */
	const resultLike = $derived.by((): FieldSummaryResult | null => {
		if (!bundle) return null;
		const test = bundle.test;
		const eyePoints = gridForVariant(test.eye, test.gridVariant);
		const clusters = findClusters(bundle.pointResults, eyePoints);
		const reliability = assessTestReliability(
			{
				flCount: test.flCount,
				flTotal: test.flTotal,
				fpCount: test.fpCount,
				fpTotal: test.fpTotal,
				fnCount: test.fnCount,
				fnTotal: test.fnTotal
			},
			test.pauses,
			{ points: bundle.pointResults, anchorStatus: test.anchorStatus, abortReason: test.abortReason }
		);
		return {
			points: bundle.pointResults,
			clusters,
			reliability,
			tier: test.tier,
			abortReason: test.abortReason,
			grossField: test.grossField,
			cF: test.cF,
			cMaxDevice: test.cMaxDevice,
			anchorStatus: test.anchorStatus,
			anchorPresentations: test.anchorPresentations,
			blindSpotXY: test.blindSpotXy,
			blindSpotStatus: test.blindSpotStatus,
			rangeLimited: test.rangeLimited,
			gridVariant: test.gridVariant,
			omittedPoints: test.omittedPoints
		};
	});

	const levels = $derived(bundle ? screeningLevelsFromPresentations(bundle.presentations) : new Map());
	const grossPoints = $derived(bundle ? grossCheckPoints(bundle.presentations) : []);
	const interpretation = $derived.by(() => {
		const b = bundle;
		if (!b) return [];
		const points = gridForVariant(b.test.eye, b.test.gridVariant).filter((p) => !b.test.omittedPoints.includes(p.id));
		const results = b.pointResults;
		return interpretField({ eye: b.test.eye, points, results, clusters: findClusters(results, points), presentations: b.presentations, abortReason: b.test.abortReason, anchorStatus: b.test.anchorStatus }).messages;
	});
</script>

<svelte:head>
	<title>{t('op.report.title')} — {t('op.appName')}</title>
</svelte:head>

{#if loading}
	<p>{t('op.report.loading')}</p>
{:else if notFound || !bundle}
	<p class="message-banner error">{t('op.report.notFound')}</p>
{:else}
	{const test = $derived(bundle.test)}
	<div class="stack" data-testid="report-root">
		<header class="report-header">
			<div>
				<h1>{t('op.report.title')}</h1>
				{#if patient}
					<p class="muted">
						{patient.name} &middot; {t('op.patient.uhid')}: {patient.uhid} &middot; {t('op.patient.ageYears', { age: patient.age })} &middot; {t(`op.patient.sex_${patient.sex}`)}
					</p>
				{/if}
				<p class="muted">{test.eye} &middot; {test.testDate}</p>
			</div>
			<div class="row no-print">
				<button class="secondary" onclick={handlePrint}>{t('op.report.print')}</button>
				<a
					class={['secondary', 'button-link', { disabled: !$syncState.online }]}
					aria-disabled={!$syncState.online}
					tabindex={$syncState.online ? 0 : -1}
					href="/api/reports/{test.id}.pdf"
					data-testid="report-download-pdf"
					onclick={handlePdfClick}
				>
					{t('op.report.downloadPdf')}
					{#if !$syncState.online}<span class="muted">({t('op.report.pdfOfflineHint')})</span>{/if}
				</a>
			</div>
		</header>

		<TierBadge tier={test.tier} testid="report-tier" />

		{#if test.abortReason === 'gross_recheck'}
			<p class="warning">{t('operator.result.gross_recheck')}</p>
		{:else if test.abortReason === 'demo_failed'}
			<p class="warning" data-testid="report-gross-field">{t('operator.result.demo_failed_warning')} {test.grossField ? t(`operator.result.gross_field_${test.grossField}`) : ''}</p>
		{/if}

		<section class="card">
			<div class="row no-print">
				<button
					type="button"
					class="secondary"
					data-testid="report-map-mode"
					onclick={() => (mapMode = mapMode === 'symbols' ? 'numbers' : 'symbols')}
				>
					{mapMode === 'symbols' ? t('operator.result.map_mode_toggle_numbers') : t('operator.result.map_mode_toggle_symbols')}
				</button>
			</div>
			<PointMap
				eye={test.eye}
				points={bundle.pointResults}
				gridVariant={test.gridVariant}
				omitted={test.omittedPoints}
				blindSpotXy={test.blindSpotXy}
				blindSpotStatus={test.blindSpotStatus}
				{levels}
				gross={grossPoints}
				mode={mapMode}
			/>
			<MapLegend gross={grossPoints.length > 0} notCounted={bundle.pointResults.some((p) => blindSpotAdjacentIds().includes(p.pointId))} />
			<p class="interpretation" data-testid="report-interpretation">{tMessages(interpretation)}</p>
		</section>

		<section class="card">
			<h2>{t('op.report.reliability')}</h2>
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

		{#if resultLike}
			<section class="card">
				<FieldSummary result={{ ...resultLike, gross: grossPoints }} {levels} durationS={test.durationS} configVersion={test.configVersion} />
			</section>
		{/if}

		<section class="card">
			<h3>{t('op.report.meta')}</h3>
			<p class="muted">
				{t('op.report.fullscreen')}: {t(`op.report.fullscreen_${test.fullscreenStatus}`)} &middot; {t('op.report.appVersion', { version: test.appVersion })}
			</p>
		</section>

		<p class="report-disclaimer">{t('op.report.disclaimer')}</p>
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
