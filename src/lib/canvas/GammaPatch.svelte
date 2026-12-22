<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	/**
	 * Gamma-match patch: a field of exact 2-device-pixel white lines on black (mean linear luminance
	 * 1/density: lines 2 px wide with a 2 px gap for 50 %, a 6 px gap for 25 %) with a solid grey square in
	 * the middle. Wider lines still fuse at a metre and survive display scaling. The technician slides the grey until the square disappears
	 * into the stripes. Drawn on a canvas at devicePixelRatio so the lines are never blurred by CSS scaling,
	 * which would corrupt the mean luminance the match relies on.
	 */
	let {
		grey,
		density = 2,
		sizePx = 240
	}: {
		/** Encoded grey drive value in [0, 1]. */
		grey: number;
		/** 2 = one white line in two (50 % mean), 4 = one in four (25 % mean). */
		density?: 2 | 4;
		sizePx?: number;
	} = $props();

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		if (!canvas) return;
		const dpr = window.devicePixelRatio || 1;
		const px = Math.round(sizePx * dpr);
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.fillStyle = '#000';
		ctx.fillRect(0, 0, px, px);
		ctx.fillStyle = '#fff';
		const line = 2;
		const period = line * density;
		for (let y = 0; y < px; y += period) ctx.fillRect(0, y, px, line);
		const v = Math.round(Math.min(1, Math.max(0, grey)) * 255);
		ctx.fillStyle = `rgb(${v},${v},${v})`;
		const inner = Math.round(px * 0.42);
		const off = Math.round((px - inner) / 2);
		ctx.fillRect(off, off, inner, inner);
	});
</script>

<canvas bind:this={canvas} style={`width:${sizePx}px;height:${sizePx}px;image-rendering:pixelated;display:block`} aria-label={t('operator.check.gamma_patch_label')}></canvas>
