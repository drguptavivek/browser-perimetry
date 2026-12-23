<script lang="ts">
	/**
	 * Point-wise change map for /reports/compare: colours each grid point by how it moved between
	 * the earlier and later test (improved / same / worse / new absolute), with a legend. Reuses
	 * `diffPoints()` so the map and the summary counts on the compare page never disagree.
	 */
	import { gridForResults } from '#lib/psychophysics/grid.js';
	import { DEFAULT_CONFIG } from '#lib/psychophysics/config.js';
	import type { Eye, GridVariant } from '#lib/psychophysics/types.js';
	import type { PointResult } from '#lib/psychophysics/types.js';
	import { t as tt } from '#lib/i18n/index.js';
	import { diffPoints, type PointDiffKind } from './compare';

	let {
		eye,
		gridVariant,
		before,
		after,
		testid
	}: {
		eye: Eye;
		before: readonly PointResult[];
		after: readonly PointResult[];
		/** Grid of the compared tests (both must share it); central supplement points are drawn when present. */
		gridVariant?: GridVariant;
		testid?: string;
	} = $props();

	const diffs = $derived(diffPoints(before, after));
	const diffById = $derived(new Map(diffs.map((d) => [d.pointId, d])));

	const pointVms = $derived(
		gridForResults(eye, gridVariant ?? '24-2-custom-central', diffs, DEFAULT_CONFIG.grid).map((gp) => {
			const kind: PointDiffKind = diffById.get(gp.id)?.kind ?? 'same';
			return { id: gp.id, x: gp.x, y: -gp.y, kind };
		})
	);

	const LEGEND: { kind: PointDiffKind; label: string }[] = [
		{ kind: 'improved', label: 'op.compare.improved' },
		{ kind: 'same', label: 'op.compare.same' },
		{ kind: 'worse', label: 'op.compare.worse' },
		{ kind: 'new_absolute', label: 'op.compare.newAbsolute' }
	];
</script>

<div class="change-map" data-testid={testid}>
	<svg class="point-map" viewBox="-34 -30 68 60" role="img" aria-labelledby="changemap-title-{eye}">
		<title id="changemap-title-{eye}">{tt('op.map.changeTitle', { eye })}</title>
		{#each pointVms as p (p.id)}
			{#if p.kind === 'new_absolute'}
				<rect class="cm-symbol cm-new_absolute" x={p.x - 2.3} y={p.y - 2.3} width="4.6" height="4.6" />
			{:else}
				<circle class="cm-symbol cm-{p.kind}" cx={p.x} cy={p.y} r={p.kind === 'same' ? 1.4 : 2.3} />
			{/if}
		{/each}
	</svg>

	<ul class="change-map-legend">
		{#each LEGEND as item (item.kind)}
			<li>
				<span class="swatch cm-{item.kind}" aria-hidden="true"></span>
				{tt(item.label)}
			</li>
		{/each}
	</ul>
</div>

<style>
	.point-map {
		width: 100%;
		height: auto;
		display: block;
		background: var(--color-surface-alt, #f5f7fa);
	}

	.cm-symbol {
		stroke: none;
	}

	.cm-improved {
		fill: var(--tier-green, #2e7d32);
	}

	.cm-same {
		fill: var(--color-border-strong, #7c8896);
	}

	.cm-worse {
		fill: var(--tier-amber, #e8a400);
	}

	.cm-new_absolute {
		fill: var(--tier-red, #c62828);
	}

	.change-map-legend {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3, 16px);
		margin-top: var(--space-2, 8px);
		font-size: 0.9rem;
	}

	.change-map-legend li {
		display: flex;
		align-items: center;
		gap: var(--space-1, 4px);
	}

	.swatch {
		width: 14px;
		height: 14px;
		border-radius: 3px;
		display: inline-block;
	}
</style>
