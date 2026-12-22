<script lang="ts">
	/**
	 * Fixation-loss / false-positive / false-negative counts with the same thresholds
	 * `assessReliability()` uses, so a technician can see *why* a test was flagged unreliable.
	 */
	import { DEFAULT_CONFIG } from '#lib/psychophysics/config.js';
	import { t as tt } from '#lib/i18n/index.js';

	let {
		counts,
		reliable,
		pauses,
		reasons = []
	}: {
		counts: {
			flCount: number;
			flTotal: number;
			fpCount: number;
			fpTotal: number;
			fnCount: number;
			fnTotal: number;
		};
		reliable: boolean;
		pauses: number;
		reasons?: string[];
	} = $props();

	const thresholds = DEFAULT_CONFIG.protocol.reliability;
	const maxPauses = DEFAULT_CONFIG.protocol.intervention.max_pauses_before_unreliable;

	function fraction(count: number, total: number): number {
		return total > 0 ? count / total : 0;
	}

	const rows = $derived([
		{
			key: 'fl',
			label: 'FL',
			count: counts.flCount,
			total: counts.flTotal,
			threshold: thresholds.fl_max_fraction,
			flagged: fraction(counts.flCount, counts.flTotal) > thresholds.fl_max_fraction
		},
		{
			key: 'fp',
			label: 'FP',
			count: counts.fpCount,
			total: counts.fpTotal,
			threshold: thresholds.fp_max_fraction,
			flagged: fraction(counts.fpCount, counts.fpTotal) > thresholds.fp_max_fraction
		},
		{
			key: 'fn',
			label: 'FN',
			count: counts.fnCount,
			total: counts.fnTotal,
			threshold: thresholds.fn_max_fraction,
			flagged: fraction(counts.fnCount, counts.fnTotal) > thresholds.fn_max_fraction
		}
	]);

	const pausesFlagged = $derived(pauses >= maxPauses);
</script>

<div class="reliability-table" data-testid="reliability-table">
	<table>
		<thead>
			<tr>
				<th></th>
				<th>{tt('op.reliability.count')}</th>
				<th>{tt('op.reliability.total')}</th>
				<th>%</th>
				<th>{tt('op.reliability.threshold')}</th>
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row (row.key)}
				<tr class={{ flagged: row.flagged }}>
					<td>{row.label}</td>
					<td>{row.count}</td>
					<td>{row.total}</td>
					<td>{row.total > 0 ? `${(fraction(row.count, row.total) * 100).toFixed(0)}%` : tt('operator.result.not_assessed')}</td>
					<td>&le;{(row.threshold * 100).toFixed(0)}%</td>
					<td>{row.flagged ? '⚠' : ''}</td>
				</tr>
			{/each}
			<tr class={{ flagged: pausesFlagged }}>
				<td>{tt('op.reliability.pauses')}</td>
				<td colspan="2">{pauses}</td>
				<td></td>
				<td>&lt;{maxPauses}</td>
				<td>{pausesFlagged ? '⚠' : ''}</td>
			</tr>
		</tbody>
	</table>
	<p class={['reliability-verdict', { muted: reliable }]}>
		{reliable ? tt('op.patient.reliableYes') : tt('op.patient.reliableNo')}
		{#if !reliable && reasons.length}
			({reasons.join(', ')})
		{/if}
	</p>
</div>

<style>
	.flagged {
		background: #fdeceb;
	}
	.reliability-verdict {
		font-weight: 700;
		margin-top: var(--space-2);
	}
</style>
