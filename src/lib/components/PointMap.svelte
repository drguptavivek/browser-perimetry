<script lang="ts">
	/**
	 * Visual-field-layout SVG of one eye's 24-2 grid. For OD, temporal is screen-right; `gridForEye`
	 * already mirrors OS so the same viewBox works for both eyes without special-casing here.
	 *
	 * Symbols: normal = filled circle, relative = ring with a dot, absolute = filled square.
	 * Confidence `low` (points at the eccentricity where a lucky guess is more likely) renders the
	 * symbol hollow (stroke only) instead of filled. Omitted points (reduced grid) are faint
	 * crosses; points with no result yet (`untested`) are a faint dot.
	 */
	import { expectedBlindSpot, gridForVariant, isSupplementPoint } from '$lib/psychophysics/grid';
	import { DEFAULT_CONFIG } from '$lib/psychophysics/config';
	import type { Confidence, Eye, GridVariant, PointClassification } from '$lib/psychophysics/types';

	interface PointMapResult {
		pointId: string;
		classification: PointClassification;
		confidence: Confidence;
	}

	let {
		eye,
		points,
		gridVariant = '24-2',
		omitted = [],
		blindSpotXy,
		testid
	}: {
		eye: Eye;
		points: readonly PointMapResult[];
		gridVariant?: GridVariant;
		omitted?: readonly string[];
		blindSpotXy?: { x: number; y: number };
		testid?: string;
	} = $props();

	const resultById = $derived(new Map(points.map((p) => [p.pointId, p])));
	const omittedSet = $derived(new Set(omitted));

	const pointVms = $derived(
		gridForVariant(eye, gridVariant ?? '24-2', DEFAULT_CONFIG.grid).map((gp) => {
			const r = resultById.get(gp.id);
			return {
				id: gp.id,
				x: gp.x,
				y: -gp.y, // flip: visual field +y is superior, SVG +y is down
				supplement: isSupplementPoint(gp.id),
				omitted: omittedSet.has(gp.id),
				classification: r?.classification ?? 'untested',
				confidence: r?.confidence ?? ('normal' as Confidence)
			};
		})
	);

	const bs = $derived(blindSpotXy ?? expectedBlindSpot(eye));
	const bsSvg = $derived({ x: bs.x, y: -bs.y });
	const temporalSide = $derived(eye === 'OD' ? 1 : -1);

	const eyeLabel = $derived(eye === 'OD' ? 'right eye (OD)' : 'left eye (OS)');
	const variantLabel = $derived((gridVariant ?? '').endsWith('-reduced') ? ', reduced grid' : '');
</script>

<svg
	class="point-map"
	viewBox="-34 -30 68 60"
	role="img"
	aria-labelledby="pointmap-title-{eye}"
	data-testid={testid}
>
	<title id="pointmap-title-{eye}">Visual field map, {eyeLabel}{variantLabel}</title>

	<ellipse class="pm-blindspot" cx={bsSvg.x} cy={bsSvg.y} rx="4" ry="3" />

	{#each pointVms as p (p.id)}
		{#if p.omitted}
			<g class="pm-omitted" transform="translate({p.x} {p.y})">
				<line x1="-1.6" y1="-1.6" x2="1.6" y2="1.6" />
				<line x1="-1.6" y1="1.6" x2="1.6" y2="-1.6" />
			</g>
		{:else if p.classification === 'untested'}
			<circle class="pm-untested" cx={p.x} cy={p.y} r="1.2" />
		{:else if p.classification === 'normal'}
			<circle class="pm-symbol" class:hollow={p.confidence === 'low'} cx={p.x} cy={p.y} r="2.3" />
		{:else if p.classification === 'relative'}
			<g>
				<circle class="pm-ring" cx={p.x} cy={p.y} r="2.3" />
				<circle class="pm-dot" class:hollow={p.confidence === 'low'} cx={p.x} cy={p.y} r="0.9" />
			</g>
		{:else}
			<rect
				class="pm-symbol"
				class:hollow={p.confidence === 'low'}
				x={p.x - 2.1}
				y={p.y - 2.1}
				width="4.2"
				height="4.2"
			/>
		{/if}
	{/each}

	<text class="pm-axis-label" x={temporalSide * 30} y="1">T</text>
	<text class="pm-axis-label" x={-temporalSide * 30} y="1">N</text>
</svg>

<style>
	.point-map {
		width: 100%;
		height: auto;
		display: block;
		background: var(--color-surface-alt, #f5f7fa);
	}

	.pm-symbol {
		fill: #12151a;
		stroke: #12151a;
		stroke-width: 0.5;
	}

	.pm-symbol.hollow {
		fill: none;
	}

	.pm-ring {
		fill: none;
		stroke: #12151a;
		stroke-width: 0.5;
	}

	.pm-dot {
		fill: #12151a;
	}

	.pm-dot.hollow {
		fill: none;
		stroke: #12151a;
		stroke-width: 0.4;
	}

	.pm-untested {
		fill: #b9c2cf;
	}

	.pm-omitted line {
		stroke: #b9c2cf;
		stroke-width: 0.4;
	}

	.pm-blindspot {
		fill: #dbe1e8;
		stroke: #9aa5b1;
		stroke-width: 0.3;
		stroke-dasharray: 1 0.6;
	}

	.pm-axis-label {
		font-size: 3px;
		fill: var(--color-text-muted, #4a5261);
		text-anchor: middle;
	}
</style>
