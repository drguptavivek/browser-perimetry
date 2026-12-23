<script lang="ts">
	import type { GrossCheckPoint } from '#lib/psychophysics/indices.js';
	/**
	 * Everything-in-one-place summary for a suprathreshold screening result: counts, clusters, the
	 * provisional weighted defect score, blind-spot status, reliability, anchor, grid and
	 * run metadata. `PointMap` shows *where* the loss is; this shows *how much* and *how sure*.
	 *
	 * `result` is intentionally a plain data shape rather than `TestResult`/`TestRecord` directly, so
	 * both the live test-session result (a `TestResult`) and a loaded report (fields taken from a
	 * `TestRecord` plus recomputed `clusters`/`reliability`) can be passed without adapting either.
	 */
	import { t } from '#lib/i18n/index.js';
	import { DEFAULT_CONFIG } from '#lib/psychophysics/config.js';
	import { computeIndices, contrastToDb, type PointLevel } from '#lib/psychophysics/indices.js';
	import type {
		AbortReason,
		AnchorStatus,
		BlindSpotStatus,
		Cluster,
		GridVariant,
		GrossFieldStatus,
		PointResult,
		ReliabilityResult,
		Tier
	} from '#lib/psychophysics/types.js';

	export interface FieldSummaryResult {
		points: readonly PointResult[];
		clusters: readonly Cluster[];
		reliability: ReliabilityResult;
		tier: Tier;
		abortReason: AbortReason | null;
		grossField: GrossFieldStatus | null;
		/** Per-point gross check outcomes, when the check ran. */
		gross?: readonly GrossCheckPoint[];
		cF: number;
		/** The device ceiling this test was run with; dB-equivalents are relative to it. */
		cMaxDevice?: number;
		anchorStatus: AnchorStatus;
		anchorPresentations: number;
		blindSpotXY: { x: number; y: number };
		blindSpotStatus: BlindSpotStatus;
		rangeLimited: boolean;
		gridVariant: GridVariant;
		omittedPoints: readonly string[];
	}

	const REASON_KEY: Record<string, string> = {
		fixation_losses: 'operator.result.fixation_losses',
		false_positives: 'operator.result.false_positives',
		false_negatives: 'operator.result.false_negatives',
		too_many_pauses: 'operator.result.too_many_pauses',
		incomplete_test: 'operator.result.incomplete_test',
		anchor_unreliable: 'operator.result.anchor_unreliable',
		insufficient_catch_trials: 'operator.result.insufficient_catch_trials'
	};

	let {
		result,
		levels,
		durationS,
		configVersion,
		testid
	}: {
		result: FieldSummaryResult;
		levels?: Map<string, PointLevel>;
		durationS?: number;
		configVersion?: string;
		testid?: string;
	} = $props();

	const idx = $derived(computeIndices(result.points, levels ?? new Map()));
	const flFraction = $derived(result.reliability.flTotal > 0 ? result.reliability.flCount / result.reliability.flTotal : 0);
	const fpFraction = $derived(result.reliability.fpTotal > 0 ? result.reliability.fpCount / result.reliability.fpTotal : 0);
	const fnFraction = $derived(result.reliability.fnTotal > 0 ? result.reliability.fnCount / result.reliability.fnTotal : 0);
	const anchorDb = $derived(contrastToDb(result.cF, result.cMaxDevice));

	const clustersSummary = $derived(
		result.clusters.length === 0
			? t('operator.result.clusters_none')
			: result.clusters
					.map((c) => t('operator.result.clusters_item', { count: c.pointIds.length, hemifield: t(`operator.result.hemifield_${c.hemifield}`) }))
					.join('; ')
	);

	const reasonsText = $derived(result.reliability.reasons.map((r) => t(REASON_KEY[r] ?? r)).join(', '));

	// Only meaningful when the blind-spot phase actually ran (it does not after a failed demonstration).
	const showBlindSpotWarning = $derived(result.blindSpotStatus === 'not_found' && result.abortReason !== 'demo_failed' && result.abortReason !== 'gross_recheck');
	const showHighFlWarning = $derived(result.reliability.reasons.includes('fixation_losses'));
	const showUnreliableWarning = $derived(!result.reliability.reliable);

	function pct(fraction: number): string {
		return `${Math.round(fraction * 100)}%`;
	}
</script>

<div class="field-summary" data-testid={testid}>
	<h2>{t('operator.result.summary_title')}</h2>
	<p>{t('operator.result.priors_warning')}</p>
	{#if result.omittedPoints.length}<p class="message-banner warn">{t('operator.result.reduced_warning')}</p>{/if}
	{#if result.anchorStatus === 'high' || result.anchorStatus === 'floor'}<p class="message-banner warn">{t('operator.result.anchor_caution')}</p>{/if}
	{#if result.abortReason === 'gross_recheck'}<p class="message-banner warn">{t('operator.result.gross_recheck')}</p>{/if}

	{#if showBlindSpotWarning}
		<p class="message-banner warn">{t('operator.result.blind_spot_not_found_warning')}</p>
	{/if}
	{#if showHighFlWarning}
		<p class="message-banner warn">{t('operator.result.high_fixation_loss_warning', { limit: DEFAULT_CONFIG.protocol.reliability.fl_max_fraction * 100 })}</p>
	{/if}
	{#if result.rangeLimited}
		<p class="message-banner warn">{t('operator.result.range_limited_warning')}</p>
	{/if}
	{#if showUnreliableWarning}
		<p class="message-banner warn">{t('operator.result.unreliable_warning')} ({reasonsText})</p>
	{/if}

	<dl>
		{#if (result.abortReason === 'demo_failed' || result.abortReason === 'gross_recheck')}
			<dt>{t('operator.result.gross_check_label')}</dt>
			<dd class="warning" data-testid="summary-gross">
				{t('operator.result.gross_check_main_not_run')}
				{#if result.gross && result.gross.length}
					{t('operator.result.gross_check_counts', { seen: result.gross.filter((g) => g.status === 'seen').length, total: result.gross.length })}
				{/if}
				{#if result.grossField}
					{t(`operator.result.gross_field_${result.grossField}`)}
				{/if}
			</dd>
		{/if}
		<dt>{t('operator.result.counts_normal')}</dt>
		<dd>{idx.normal}</dd>

		<dt>{t('operator.result.counts_relative')}</dt>
		<dd>{idx.relative}</dd>

		<dt>{t('operator.result.counts_absolute')}</dt>
		<dd>{idx.absolute}</dd>

		<dt>{t('operator.result.counts_untested')}</dt>
		<dd>{idx.untested}</dd>

		<dt>{t('operator.result.clusters_label')}</dt>
		<dd>{clustersSummary}</dd>

		<dt>{t('operator.result.deviation_label')}</dt>
		<dd>
			{Math.abs(idx.deviationLowerBoundDb).toFixed(1)}
			<span class="explanation">{t('operator.result.deviation_explanation')}</span>
		</dd>

		<dt>{t('operator.result.clamped_points_label')}</dt>
		<dd>{idx.clampedPoints}</dd>

		<dt>{t('operator.result.blind_spot_label')}</dt>
		<dd>
			{#if result.blindSpotStatus === 'mapped'}
				{t('operator.result.blind_spot_mapped', { x: result.blindSpotXY.x.toFixed(1), y: result.blindSpotXY.y.toFixed(1) })}
			{:else}
				{t('operator.result.blind_spot_not_found')}
			{/if}
		</dd>

		<dt>{t('operator.result.fixation_losses')}</dt>
		<dd>{result.reliability.flTotal ? `${result.reliability.flCount}/${result.reliability.flTotal} (${pct(flFraction)})` : t('operator.result.not_assessed')}</dd>

		<dt>{t('operator.result.false_positives')}</dt>
		<dd>{result.reliability.fpTotal ? `${result.reliability.fpCount}/${result.reliability.fpTotal} (${pct(fpFraction)})` : t('operator.result.not_assessed')}</dd>

		<dt>{t('operator.result.false_negatives')}</dt>
		<dd>{result.reliability.fnTotal ? `${result.reliability.fnCount}/${result.reliability.fnTotal} (${pct(fnFraction)})` : t('operator.result.not_assessed')}</dd>

		<dt>{t('operator.result.reliable_label')}</dt>
		<dd>
			{result.reliability.reliable ? t('operator.result.reliable_yes') : t('operator.result.reliable_no')}
			{#if !result.reliability.reliable && reasonsText}({reasonsText}){/if}
		</dd>

		<dt>{t('operator.result.anchor_cf_label')}</dt>
		<dd>
			{#if result.anchorPresentations === 0}
				{t('operator.result.anchor_not_measured')}
			{:else}
				{result.cF.toFixed(3)} ({anchorDb.toFixed(1)} dB) &middot; {t(`operator.result.anchor_status_${result.anchorStatus}`)}
			{/if}
		</dd>

		<dt>{t('operator.result.grid_variant_label')}</dt>
		<dd>{result.gridVariant}</dd>

		<dt>{t('operator.result.omitted_points_label')}</dt>
		<dd>{result.omittedPoints.length ? result.omittedPoints.join(', ') : t('operator.result.omitted_points_none')}</dd>

		{#if durationS !== undefined}
			<dt>{t('operator.result.duration_label')}</dt>
			<dd>{t('operator.result.duration_seconds', { seconds: Math.round(durationS) })}</dd>
		{/if}

		{#if configVersion}
			<dt>{t('operator.result.config_version_label')}</dt>
			<dd>{configVersion}</dd>
		{/if}
	</dl>
</div>

<style>
	.field-summary {
		display: flex;
		flex-direction: column;
		gap: var(--space-2, 8px);
	}

	.field-summary dl {
		display: grid;
		grid-template-columns: minmax(140px, 220px) 1fr;
		gap: var(--space-2, 8px) var(--space-3, 16px);
		margin: 0;
	}

	.field-summary dt {
		font-weight: 600;
		color: var(--color-text-muted, #4a5261);
	}

	.field-summary dd {
		margin: 0;
	}

	.field-summary .explanation {
		display: block;
		font-size: 0.85rem;
		color: var(--color-text-muted, #4a5261);
	}
</style>
