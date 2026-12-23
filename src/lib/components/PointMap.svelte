<script lang="ts">
	import type { GrossCheckPoint } from '#lib/psychophysics/indices.js';
	/**
	 * Visual-field-layout SVG of one eye's 24-2 grid. For OD, temporal is screen-right; `gridForEye`
	 * already mirrors OS so the same viewBox works for both eyes without special-casing here.
	 *
	 * This is a suprathreshold screen: every point is known only as a bracket (seen at its screening
	 * level; seen only at the device ceiling; not seen even there), never a threshold. `mode="symbols"`
	 * draws that bracket as a shape (open circle / half-filled circle / filled square); `mode="numbers"`
	 * shows delivered levels and response codes instead ("S18", "R18", "M0") using `levels`
	 * (see `screeningLevelsFromPresentations()` in `indices.ts`). Confidence `low` (points at the
	 * eccentricity where a lucky guess is more likely) always renders as an outline only, dashed,
	 * never filled, regardless of classification. Central supplement points (24-2C, 2 deg apart) draw
	 * at 60% size so adjacent symbols never overlap. The two points adjacent to the blind spot render
	 * in grey (`excludedFromCounts`) to show they are reported but not counted (see `countablePoints()`).
	 */
	import { blindSpotAdjacentIds, expectedBlindSpot, gridForResults, isSupplementPoint } from '#lib/psychophysics/grid.js';
	import { DEFAULT_CONFIG } from '#lib/psychophysics/config.js';
	import type { BlindSpotStatus, Confidence, Eye, GridVariant, PointClassification } from '#lib/psychophysics/types.js';
	import type { PointLevel } from '#lib/psychophysics/indices.js';
	import { t } from '#lib/i18n/index.js';
	import MapLegend from './MapLegend.svelte';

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
		blindSpotStatus = 'mapped',
		levels,
		gross = [],
		mode = 'symbols',
		showLegend = false,
		size,
		testid
	}: {
		eye: Eye;
		points: readonly PointMapResult[];
		gridVariant?: GridVariant;
		omitted?: readonly string[];
		blindSpotXy?: { x: number; y: number };
		blindSpotStatus?: BlindSpotStatus;
		levels?: Map<string, PointLevel>;
		/** Gross field check outcomes (after a failed demonstration): drawn as large size-V marks over the untested grid. */
		gross?: readonly GrossCheckPoint[];
		mode?: 'symbols' | 'numbers';
		showLegend?: boolean;
		size?: number;
		testid?: string;
	} = $props();

	// Symbol sizes in degrees (the viewBox is degree-scaled, so these double as SVG user units).
	// One size for every classification: fill and shape carry the meaning, size carries none.
	const R_NORMAL = 1.5;
	const R_RELATIVE = 1.5;
	const HALF_ABSOLUTE = 1.5; // square side 3.0
	/** Gross-check marks: the size V-equivalent spot is 1.72 deg across; drawn larger so the coarse 12-point map reads at a glance. */
	const R_GROSS = 2.4;
	const R_UNTESTED = 0.5;
	const CROSS_ARM = 1.1;
	const SUPPLEMENT_SCALE = 0.6;
	const RING_RADII_DEG = [10, 20];
	const FONT_MAIN = 2.6;
	const FONT_SUPPLEMENT_SCALE = 0.7;

	const INK = 'var(--color-text, #12151a)';
	const MUTED = 'var(--color-border-strong, #7c8896)';
	const FAINT = 'var(--color-border, #b9c2cf)';

	const resultById = $derived(new Map(points.map((p) => [p.pointId, p])));
	const omittedSet = $derived(new Set(omitted));
	const excludedSet = $derived(new Set(blindSpotAdjacentIds(DEFAULT_CONFIG.grid)));

	const pointVms = $derived(
		gridForResults(eye, gridVariant ?? '24-2', points, DEFAULT_CONFIG.grid).map((gp) => {
			const r = resultById.get(gp.id);
			const classification = r?.classification ?? 'untested';
			const excluded = excludedSet.has(gp.id);
			const supplement = isSupplementPoint(gp.id);
			return {
				id: gp.id,
				x: gp.x,
				y: -gp.y, // flip: visual field +y is superior, SVG +y is down
				supplement,
				scale: supplement ? SUPPLEMENT_SCALE : 1,
				omitted: omittedSet.has(gp.id),
				excluded,
				classification,
				confidence: r?.confidence ?? ('normal' as Confidence),
				level: levels?.get(gp.id),
				color: excluded ? MUTED : classification === 'untested' ? FAINT : INK
			};
		})
	);

	const bs = $derived(blindSpotXy ?? expectedBlindSpot(eye));
	const bsSvg = $derived({ x: bs.x, y: -bs.y });
	const temporalSide = $derived(eye === 'OD' ? 1 : -1);

	const eyeLabel = $derived(t(eye === 'OD' ? 'operator.eye.eye_od' : 'operator.eye.eye_os'));
	const variantLabel = $derived((gridVariant ?? '').endsWith('-reduced') ? t('op.map.reducedSuffix') : '');

	function label(p: { classification: PointClassification; level?: PointLevel }): string {
		if (p.classification === 'untested') return '·';
		const n = p.level ? Math.round(p.level.screeningDb) : 0;
		if (p.classification === 'normal') return `S${n}`;
		if (p.classification === 'relative') return `R${n}`;
		return 'M0';
	}
</script>

<div class="point-map-wrap" style:max-width={size ? `${size}px` : undefined}>
	{#if mode === 'numbers'}<p class="numeric-key">{t('operator.result.numeric_observation_key')}</p>{/if}
	<svg
		class="point-map"
		viewBox="-34 -30 68 60"
		role="img"
		aria-labelledby="pointmap-title-{eye}"
		data-testid={testid}
	>
		<title id="pointmap-title-{eye}">{t('op.map.title', { eye: eyeLabel })}{variantLabel}</title>

		<!-- meridians -->
		<line class="pm-meridian" x1="-33" y1="0" x2="33" y2="0" />
		<line class="pm-meridian" x1="0" y1="-29" x2="0" y2="29" />

		<!-- eccentricity rings -->
		{#each RING_RADII_DEG as ring (ring)}
			<circle class="pm-ring" cx="0" cy="0" r={ring} />
			<text class="pm-ring-label" x={ring * 0.7071} y={-ring * 0.7071}>{ring}&deg;</text>
		{/each}

		<!-- blind spot -->
		<ellipse
			class={['pm-blindspot', { 'not-found': blindSpotStatus === 'not_found' }]}
			cx={bsSvg.x}
			cy={bsSvg.y}
			rx="2.75"
			ry="3.75"
		/>
		<text class="pm-blindspot-label" x={bsSvg.x} y={bsSvg.y}>BS</text>

		{#each pointVms as p (p.id)}
			{#if p.omitted}
				<g class="pm-omitted" transform="translate({p.x} {p.y})">
					<line x1={-CROSS_ARM * p.scale} y1={-CROSS_ARM * p.scale} x2={CROSS_ARM * p.scale} y2={CROSS_ARM * p.scale} />
					<line x1={-CROSS_ARM * p.scale} y1={CROSS_ARM * p.scale} x2={CROSS_ARM * p.scale} y2={-CROSS_ARM * p.scale} />
				</g>
			{:else if mode === 'numbers'}
				<text
					class="pm-number"
					x={p.x}
					y={p.y}
					font-size={FONT_MAIN * (p.supplement ? FONT_SUPPLEMENT_SCALE : 1)}
					style="fill:{p.color}"
				>{label(p)}</text>
			{:else if p.classification === 'untested'}
				<circle class="pm-untested" cx={p.x} cy={p.y} r={R_UNTESTED * p.scale} style="fill:{p.color}" />
			{:else if p.classification === 'normal'}
				<circle
					class={['pm-normal', { 'pm-low': p.confidence === 'low' }]}
					cx={p.x}
					cy={p.y}
					r={R_NORMAL * p.scale}
					style="stroke:{p.color}"
				/>
			{:else if p.classification === 'relative'}
				{#if p.confidence === 'low'}
					<circle class="pm-relative-outline pm-low" cx={p.x} cy={p.y} r={R_RELATIVE * p.scale} style="stroke:{p.color}" />
				{:else}
					<g>
						<path
							class="pm-relative-fill"
							d={`M ${p.x} ${p.y - R_RELATIVE * p.scale} A ${R_RELATIVE * p.scale} ${R_RELATIVE * p.scale} 0 0 0 ${p.x} ${p.y + R_RELATIVE * p.scale} Z`}
							style="fill:{p.color}"
						/>
						<circle class="pm-relative-outline" cx={p.x} cy={p.y} r={R_RELATIVE * p.scale} style="stroke:{p.color}" />
					</g>
				{/if}
			{:else if p.confidence === 'low'}
				<rect
					class="pm-absolute-outline pm-low"
					x={p.x - HALF_ABSOLUTE * p.scale}
					y={p.y - HALF_ABSOLUTE * p.scale}
					width={2 * HALF_ABSOLUTE * p.scale}
					height={2 * HALF_ABSOLUTE * p.scale}
					style="stroke:{p.color}"
				/>
			{:else}
				<rect
					class="pm-absolute-fill"
					x={p.x - HALF_ABSOLUTE * p.scale}
					y={p.y - HALF_ABSOLUTE * p.scale}
					width={2 * HALF_ABSOLUTE * p.scale}
					height={2 * HALF_ABSOLUTE * p.scale}
					style="fill:{p.color}"
				/>
			{/if}
		{/each}

		{#each gross as g (g.pointId)}
			{#if g.status === 'seen'}
				<circle class="pm-gross pm-gross-seen" cx={g.xDeg} cy={-g.yDeg} r={R_GROSS} />
			{:else if g.status === 'missed'}
				<rect class="pm-gross pm-gross-missed" x={g.xDeg - R_GROSS} y={-g.yDeg - R_GROSS} width={2 * R_GROSS} height={2 * R_GROSS} />
			{:else}
				<g>
					<path class="pm-gross pm-gross-missed" d={`M ${g.xDeg} ${-g.yDeg - R_GROSS} A ${R_GROSS} ${R_GROSS} 0 0 0 ${g.xDeg} ${-g.yDeg + R_GROSS} Z`} />
					<circle class="pm-gross pm-gross-seen" cx={g.xDeg} cy={-g.yDeg} r={R_GROSS} />
				</g>
			{/if}
		{/each}

		<text class="pm-axis-label" x={temporalSide * 30} y="1">T</text>
		<text class="pm-axis-label" x={-temporalSide * 30} y="1">N</text>
		<text class="pm-axis-label" x="0" y="-27">S</text>
		<text class="pm-axis-label" x="0" y="28.5">I</text>
	</svg>

	{#if showLegend}
		<MapLegend notCounted={pointVms.some((p) => p.excluded)} />
	{/if}
</div>

<style>
	.point-map-wrap {
		display: block;
	}

	.point-map {
		width: 100%;
		height: auto;
		display: block;
		background: var(--color-surface-alt, #f5f7fa);
	}

	.pm-meridian {
		stroke: var(--color-border, #b9c2cf);
		stroke-width: 0.15;
	}

	.pm-ring {
		fill: none;
		stroke: var(--color-border, #b9c2cf);
		stroke-width: 0.15;
		stroke-dasharray: 0.6 0.6;
	}

	.pm-ring-label {
		font-size: 1.6px;
		fill: var(--color-text-muted, #4a5261);
		text-anchor: middle;
	}

	.pm-low {
		stroke-dasharray: 0.6 0.5;
	}

	.pm-normal {
		fill: none;
		stroke-width: 0.35;
	}

	.pm-relative-outline {
		fill: none;
		stroke-width: 0.35;
	}

	.pm-relative-fill {
		stroke: none;
	}

	.pm-absolute-outline {
		fill: none;
		stroke-width: 0.4;
	}

	.pm-absolute-fill {
		stroke: none;
	}

	.pm-gross-seen {
		fill: none;
		stroke: #1f4e9c;
		stroke-width: 0.6;
	}
	.pm-gross-missed {
		fill: #1f4e9c;
		stroke: #1f4e9c;
		stroke-width: 0.5;
	}

	.pm-untested {
		fill: var(--color-border, #b9c2cf);
	}

	.pm-omitted line {
		stroke: var(--color-border, #b9c2cf);
		stroke-width: 0.3;
	}

	.pm-number {
		text-anchor: middle;
		dominant-baseline: central;
		font-weight: 600;
	}

	.pm-blindspot {
		fill: #dbe1e8;
		stroke: #9aa5b1;
		stroke-width: 0.3;
	}

	.pm-blindspot.not-found {
		fill: none;
		stroke-dasharray: 1 0.6;
	}

	.pm-blindspot-label {
		font-size: 1.8px;
		fill: var(--color-text-muted, #4a5261);
		text-anchor: middle;
		dominant-baseline: central;
	}

	.pm-axis-label {
		font-size: 3px;
		fill: var(--color-text-muted, #4a5261);
		text-anchor: middle;
	}
</style>
