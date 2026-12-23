<script lang="ts">
	/**
	 * Legend for PointMap: what each symbol means and the dB-bracket wording behind it. Static —
	 * no props — so the result step and the report page can each drop one copy next to their map.
	 * Kept in lockstep with PointMap's symbol set (see that file's header comment for the bracket
	 * semantics: normal = seen at screening level, relative = seen only at the device ceiling,
	 * absolute = not seen even there).
	 */
	import { t } from '#lib/i18n/index.js';

	let { testid, gross = false, notCounted = false }: { testid?: string; /** Show the gross-field-check rows. */ gross?: boolean; /** The test recorded points beside the blind spot (before protocol 1.8.0). */ notCounted?: boolean } = $props();
</script>

<ul class="map-legend" data-testid={testid}>
	<li>
		<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6" class="legend-normal" /></svg>
		<span><strong>{t('operator.result.legend_normal')}</strong> &mdash; {t('operator.result.legend_normal_detail')}</span>
	</li>
	<li>
		<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true">
			<path d="M10,4 A6,6 0 0,0 10,16 Z" class="legend-relative-fill" />
			<circle cx="10" cy="10" r="6" class="legend-relative-outline" />
		</svg>
		<span><strong>{t('operator.result.legend_relative')}</strong> &mdash; {t('operator.result.legend_relative_detail')}</span>
	</li>
	<li>
		<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="4.5" width="11" height="11" class="legend-absolute" /></svg>
		<span><strong>{t('operator.result.legend_absolute')}</strong> &mdash; {t('operator.result.legend_absolute_detail')}</span>
	</li>
	<li>
		<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6" class="legend-low" /></svg>
		<span>{t('operator.result.legend_low_confidence')}</span>
	</li>
	<li>
		<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="10" rx="7" ry="5" class="legend-blindspot" /></svg>
		<span>{t('operator.result.legend_blind_spot')}</span>
	</li>
	{#if notCounted}
		<li>
			<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6" class="legend-excluded" /></svg>
			<span>{t('operator.result.legend_not_counted')}</span>
		</li>
	{/if}
	{#if gross}
		<li>
			<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" class="legend-gross-seen" /></svg>
			<span>{t('operator.result.legend_gross_seen')}</span>
		</li>
		<li>
			<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="14" height="14" class="legend-gross-missed" /></svg>
			<span>{t('operator.result.legend_gross_missed')}</span>
		</li>
		<li>
			<svg class="legend-swatch" viewBox="0 0 20 20" aria-hidden="true"><path d="M10,3 A7,7 0 0,0 10,17 Z" class="legend-gross-missed" /><circle cx="10" cy="10" r="7" class="legend-gross-seen" /></svg>
			<span>{t('operator.result.legend_gross_partial')}</span>
		</li>
	{/if}
</ul>

<style>
	.map-legend {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3, 16px) var(--space-4, 24px);
		font-size: 0.85rem;
		color: var(--color-text, #12151a);
		margin: var(--space-2, 8px) 0;
	}

	.map-legend li {
		display: flex;
		align-items: center;
		gap: var(--space-1, 4px);
	}

	.legend-gross-seen {
		fill: none;
		stroke: #1f4e9c;
		stroke-width: 2;
	}
	.legend-gross-missed {
		fill: #1f4e9c;
	}

	.legend-swatch {
		width: 20px;
		height: 20px;
		flex: none;
	}

	.legend-normal {
		fill: none;
		stroke: var(--color-text, #12151a);
		stroke-width: 1.4;
	}

	.legend-relative-fill {
		fill: var(--color-text, #12151a);
		stroke: none;
	}

	.legend-relative-outline {
		fill: none;
		stroke: var(--color-text, #12151a);
		stroke-width: 1.4;
	}

	.legend-absolute {
		fill: var(--color-text, #12151a);
	}

	.legend-low {
		fill: none;
		stroke: var(--color-text, #12151a);
		stroke-width: 1.4;
		stroke-dasharray: 2.2 1.8;
	}

	.legend-blindspot {
		fill: #dbe1e8;
		stroke: #9aa5b1;
		stroke-width: 1;
	}

	.legend-excluded {
		fill: var(--color-border-strong, #7c8896);
	}
</style>
