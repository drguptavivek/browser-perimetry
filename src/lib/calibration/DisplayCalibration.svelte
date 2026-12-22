<script lang="ts">
	import { onMount } from 'svelte';
	import { DEFAULT_CONFIG } from '$lib/psychophysics/config';
	import { currentDisplayFingerprint, detectDisplayFingerprint, newDisplayProfileId } from './profiles';
	import type { CalibrationBoundsPx, DisplayCalibration } from './types';

	let {
			oncomplete,
		oncancel,
		initial = null,
		initialProfile = null
	}: {
		oncomplete: (profile: DisplayCalibration) => void;
		oncancel: () => void;
		initial?: DisplayCalibration | null;
		/** Alias accepted for callers that use a descriptive prop name. */
		initialProfile?: DisplayCalibration | null;
	} = $props();
	function profileForEdit(): DisplayCalibration | null {
		return initialProfile ?? initial;
	}

	type Corner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
	type Viewport = { cssWidth: number; cssHeight: number; dpr: number; scale: number };

	const REFERENCE_LENGTH_MM = DEFAULT_CONFIG.protocol.setup.reference_length_mm as 150;
	const HANDLE_MARGIN = 28;
	const MIN_BOUNDS_SIZE = 80;
	const MIN_LINE_PX = 80;

	function viewportNow(): Viewport {
		return {
			cssWidth: typeof window === 'undefined' ? 0 : window.innerWidth,
			cssHeight: typeof window === 'undefined' ? 0 : window.innerHeight,
			dpr: typeof window === 'undefined' || !Number.isFinite(window.devicePixelRatio) ? 1 : window.devicePixelRatio,
			scale: typeof window === 'undefined' || !window.visualViewport || !Number.isFinite(window.visualViewport.scale) ? 1 : window.visualViewport.scale
		};
	}

	function clamp(value: number, low: number, high: number): number {
		return Math.min(high, Math.max(low, value));
	}

	function initialLabel(profile: DisplayCalibration | null): string {
		return profile?.label ?? '';
	}

	function initialBounds(view: Viewport): CalibrationBoundsPx {
		const left = Math.min(HANDLE_MARGIN, Math.max(0, view.cssWidth / 10));
		const top = Math.min(HANDLE_MARGIN, Math.max(0, view.cssHeight / 10));
		const right = Math.max(left + MIN_BOUNDS_SIZE, view.cssWidth - left);
		const bottom = Math.max(top + MIN_BOUNDS_SIZE, view.cssHeight - top);
		return {
			left: clamp(left, 0, Math.max(0, view.cssWidth - MIN_BOUNDS_SIZE)),
			top: clamp(top, 0, Math.max(0, view.cssHeight - MIN_BOUNDS_SIZE)),
			right: clamp(right, MIN_BOUNDS_SIZE, view.cssWidth),
			bottom: clamp(bottom, MIN_BOUNDS_SIZE, view.cssHeight)
		};
	}

	let viewport = $state<Viewport>({ cssWidth: 0, cssHeight: 0, dpr: 1, scale: 1 });
	let bounds = $state<CalibrationBoundsPx>({ left: 0, top: 0, right: 0, bottom: 0 });
	let linePx = $state(240);
	let label = $state('');
	let geometryChanged = $state(false);
	let fullscreenMessage = $state('');
	let detectionMessage = $state('');
	let validationMessage = $state('');
	let activeCorner = $state<Corner | null>(null);
	let lineDragging = $state(false);

	const boundWidth = $derived(Math.max(0, bounds.right - bounds.left));
	const boundHeight = $derived(Math.max(0, bounds.bottom - bounds.top));
	const maxLinePx = $derived(Math.max(MIN_LINE_PX, viewport.cssWidth - HANDLE_MARGIN * 2));
	const pxPerMm = $derived(linePx / REFERENCE_LENGTH_MM);
	const physicalWidthCm = $derived(pxPerMm > 0 ? boundWidth / pxPerMm / 10 : 0);
	const physicalHeightCm = $derived(pxPerMm > 0 ? boundHeight / pxPerMm / 10 : 0);

	function clampBounds(next: CalibrationBoundsPx, view: Viewport): CalibrationBoundsPx {
		const maxWidth = Math.max(MIN_BOUNDS_SIZE, view.cssWidth);
		const maxHeight = Math.max(MIN_BOUNDS_SIZE, view.cssHeight);
		const left = clamp(Number.isFinite(next.left) ? next.left : HANDLE_MARGIN, 0, Math.max(0, maxWidth - MIN_BOUNDS_SIZE));
		const top = clamp(Number.isFinite(next.top) ? next.top : HANDLE_MARGIN, 0, Math.max(0, maxHeight - MIN_BOUNDS_SIZE));
		const right = clamp(Number.isFinite(next.right) ? next.right : maxWidth - HANDLE_MARGIN, left + MIN_BOUNDS_SIZE, maxWidth);
		const bottom = clamp(Number.isFinite(next.bottom) ? next.bottom : maxHeight - HANDLE_MARGIN, top + MIN_BOUNDS_SIZE, maxHeight);
		return { left, top, right, bottom };
	}

	function refreshViewport(): void {
		const next = viewportNow();
		if (viewport.cssWidth > 0 && (next.cssWidth !== viewport.cssWidth || next.cssHeight !== viewport.cssHeight || next.dpr !== viewport.dpr || next.scale !== viewport.scale)) {
			geometryChanged = true;
			validationMessage = next.scale !== 1
				? 'Browser zoom or touch zoom must be 100%. Reset zoom, then check the line and corners again.'
				: 'The viewport changed. Check the line and corners again before saving.';
		}
		viewport = next;
		bounds = clampBounds(bounds.right > 0 ? bounds : initialBounds(next), next);
		linePx = clamp(linePx, MIN_LINE_PX, Math.max(MIN_LINE_PX, next.cssWidth - HANDLE_MARGIN * 2));
	}

	onMount(() => {
		const first = viewportNow();
		label = initialLabel(profileForEdit());
		viewport = first;
		const existing = profileForEdit();
		if (existing && existing.viewport.cssWidth === first.cssWidth && existing.viewport.cssHeight === first.cssHeight) {
			bounds = clampBounds(existing.boundsPx, first);
			linePx = clamp(existing.pxPerMm * REFERENCE_LENGTH_MM, MIN_LINE_PX, Math.max(MIN_LINE_PX, first.cssWidth - HANDLE_MARGIN * 2));
		} else {
			bounds = initialBounds(first);
			linePx = clamp(Math.min(240, first.cssWidth - HANDLE_MARGIN * 2), MIN_LINE_PX, Math.max(MIN_LINE_PX, first.cssWidth - HANDLE_MARGIN * 2));
		}
		window.addEventListener('resize', refreshViewport);
		window.addEventListener('orientationchange', refreshViewport);
		window.visualViewport?.addEventListener('resize', refreshViewport);
		return () => {
			window.removeEventListener('resize', refreshViewport);
			window.removeEventListener('orientationchange', refreshViewport);
			window.visualViewport?.removeEventListener('resize', refreshViewport);
		};
	});

	async function enterFullscreen(): Promise<void> {
		if (typeof document === 'undefined') return;
		try {
			if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
				await document.documentElement.requestFullscreen();
			}
			fullscreenMessage = document.fullscreenElement ? 'Fullscreen active.' : 'Fullscreen is unavailable; calibrating this visible viewport.';
		} catch {
			fullscreenMessage = 'Fullscreen was unavailable; calibrating this visible viewport.';
		}
		refreshViewport();
	}

	async function detectDisplays(): Promise<void> {
		const detected = await detectDisplayFingerprint();
		detectionMessage = detected.screenId
			? 'Display hint detected. It will be used with the measured screen dimensions.'
			: 'This browser does not expose a display hint. Use the named profile and visible dimensions.';
	}

	function setLineWidth(value: number): void {
		linePx = clamp(value, MIN_LINE_PX, maxLinePx);
		geometryChanged = false;
		validationMessage = '';
	}

	function beginLineDrag(event: PointerEvent): void {
		if (viewport.cssWidth <= 0) return;
		lineDragging = true;
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		updateLineFromPointer(event);
	}

	function updateLineFromPointer(event: PointerEvent): void {
		if (!lineDragging) return;
		const center = viewport.cssWidth / 2;
		setLineWidth(Math.abs(event.clientX - center) * 2);
	}

	function endLineDrag(): void {
		lineDragging = false;
	}

	function moveCorner(corner: Corner, dx: number, dy: number): void {
		const next = { ...bounds };
		if (corner.includes('Left')) next.left = clamp(next.left + dx, 0, next.right - MIN_BOUNDS_SIZE);
		if (corner.includes('Right')) next.right = clamp(next.right + dx, next.left + MIN_BOUNDS_SIZE, viewport.cssWidth);
		if (corner.includes('top') || corner === 'topLeft' || corner === 'topRight') next.top = clamp(next.top + dy, 0, next.bottom - MIN_BOUNDS_SIZE);
		if (corner.includes('bottom')) next.bottom = clamp(next.bottom + dy, next.top + MIN_BOUNDS_SIZE, viewport.cssHeight);
		bounds = next;
		geometryChanged = false;
		validationMessage = '';
	}

	function beginCornerDrag(event: PointerEvent, corner: Corner): void {
		activeCorner = corner;
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		const element = event.currentTarget as HTMLElement;
		const startX = event.clientX;
		const startY = event.clientY;
		const startBounds = { ...bounds };
		const move = (nextEvent: PointerEvent) => {
			const dx = nextEvent.clientX - startX;
			const dy = nextEvent.clientY - startY;
			bounds = clampBounds(
				{
					left: corner.includes('Left') ? startBounds.left + dx : startBounds.left,
					top: corner.startsWith('top') ? startBounds.top + dy : startBounds.top,
					right: corner.includes('Right') ? startBounds.right + dx : startBounds.right,
					bottom: corner.startsWith('bottom') ? startBounds.bottom + dy : startBounds.bottom
				},
				viewport
			);
			geometryChanged = false;
			validationMessage = '';
		};
		const end = () => {
			activeCorner = null;
			element.removeEventListener('pointermove', move);
			element.removeEventListener('pointerup', end);
			element.removeEventListener('pointercancel', end);
		};
		element.addEventListener('pointermove', move);
		element.addEventListener('pointerup', end);
		element.addEventListener('pointercancel', end);
	}

	function handleCornerKey(event: KeyboardEvent, corner: Corner): void {
		const step = event.shiftKey ? 10 : 1;
		const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
		const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
		if (!dx && !dy) return;
		event.preventDefault();
		moveCorner(corner, dx, dy);
	}

	function complete(): void {
		refreshViewport();
		if (geometryChanged) return;
		const current = viewportNow();
		const fingerprint = currentDisplayFingerprint();
		const valid =
			label.trim().length > 0 &&
			Number.isFinite(pxPerMm) &&
			pxPerMm > 0 &&
			Number.isFinite(boundWidth) &&
			Number.isFinite(boundHeight) &&
			boundWidth >= MIN_BOUNDS_SIZE &&
			boundHeight >= MIN_BOUNDS_SIZE &&
			linePx <= current.cssWidth - HANDLE_MARGIN * 2 &&
			bounds.left >= 0 &&
			bounds.top >= 0 &&
			bounds.right <= current.cssWidth &&
			bounds.bottom <= current.cssHeight &&
			current.cssWidth > 0 &&
			current.cssHeight > 0 &&
			viewport.scale === 1;
		if (!valid) {
			validationMessage = label.trim().length === 0
				? 'Enter a name for this display.'
				: viewport.scale !== 1
					? 'Reset browser or touch zoom to 100% before saving.'
					: 'Adjust the calibration line and visible corners before saving.';
			return;
		}
		validationMessage = '';
		oncomplete({
			id: profileForEdit()?.id ?? newDisplayProfileId(),
			label: label.trim(),
			calibratedAt: new Date().toISOString(),
			rulerLengthMm: REFERENCE_LENGTH_MM,
			pxPerMm,
			boundsPx: { ...bounds },
			viewport: { ...current },
			screen: fingerprint
		});
	}
</script>

<div class="calibration" role="dialog" aria-modal="true" aria-labelledby="calibration-title" data-testid="display-calibration">
	<section class="calibration-panel top-panel" data-testid="calibration-top-panel">
		<h1 id="calibration-title">Display calibration</h1>
		<p>Operator setup: use a physical ruler. This overlay records the usable visible area for this display.</p>
		<div class="controls">
			<label>
				Display name
				<input data-testid="display-label" type="text" bind:value={label} maxlength="80" placeholder="Room 2 — Dell P2422H, brightness 100 %" />
			</label>
			<button type="button" class="secondary" data-testid="fullscreen-button" onclick={enterFullscreen}>Use fullscreen</button>
			<button type="button" class="secondary" data-testid="detect-displays" onclick={detectDisplays}>Detect displays</button>
		</div>
		{#if fullscreenMessage}<p class="status" role="status">{fullscreenMessage}</p>{/if}
		{#if detectionMessage}<p class="status" role="status">{detectionMessage}</p>{/if}
	</section>

	<section class="calibration-panel bottom-panel" data-testid="calibration-bottom-panel">
		<p class="instruction">Adjust the centred 15 cm line until it matches the ruler. Use the slider, fine buttons, or drag either endpoint.</p>
		<div class="line-controls" aria-label="15 centimetre calibration line">
			<button type="button" class="secondary fine" onclick={() => setLineWidth(linePx - 1)} aria-label="Shorten calibration line by one pixel">−</button>
			<input data-testid="ruler-slider" type="range" min={MIN_LINE_PX} max={maxLinePx} step="1" value={linePx} oninput={(event) => setLineWidth(Number(event.currentTarget.value))} aria-label="Calibration line length in pixels" />
			<button type="button" class="secondary fine" onclick={() => setLineWidth(linePx + 1)} aria-label="Lengthen calibration line by one pixel">+</button>
			<span>{Math.round(linePx)} px for 150 mm</span>
		</div>
		<p class="instruction">Move each corner until its marker is fully visible at the usable screen edge. The rectangle remains axis aligned. Arrow keys move the focused marker; hold Shift for 10 px.</p>
		<p class="preview">Usable area: {physicalWidthCm.toFixed(1)} × {physicalHeightCm.toFixed(1)} cm ({Math.round(boundWidth)} × {Math.round(boundHeight)} CSS px)</p>
		{#if validationMessage}<p class="error" role="alert">{validationMessage}</p>{/if}
		<div class="actions">
			<button type="button" class="secondary" data-testid="cancel-calibration" onclick={oncancel}>Cancel</button>
			<button type="button" data-testid="save-calibration" onclick={complete} disabled={geometryChanged || viewport.cssWidth <= 0}>Save calibration</button>
		</div>
	</section>

	<div class="calibration-stage" aria-label="Calibration markers">
		<div class="ruler-line" data-testid="calibration-ruler" style={`width:${linePx}px`}>
			<button type="button" class="line-handle left" onpointerdown={beginLineDrag} onpointermove={updateLineFromPointer} onpointerup={endLineDrag} onpointercancel={endLineDrag} aria-label="Drag left endpoint"></button>
			<div class="line-label">15 cm</div>
			<button type="button" class="line-handle right" onpointerdown={beginLineDrag} onpointermove={updateLineFromPointer} onpointerup={endLineDrag} onpointercancel={endLineDrag} aria-label="Drag right endpoint"></button>
		</div>
		<div class="bounds-rectangle" style={`left:${bounds.left}px;top:${bounds.top}px;width:${boundWidth}px;height:${boundHeight}px`}></div>
		{#each [
			['topLeft', bounds.left, bounds.top],
			['topRight', bounds.right, bounds.top],
			['bottomLeft', bounds.left, bounds.bottom],
			['bottomRight', bounds.right, bounds.bottom]
		] as [corner, x, y]}
			<button
				type="button"
				class="corner-marker {corner}"
				style={`left:${x}px;top:${y}px`}
				aria-label={`Move ${corner} corner`}
				onpointerdown={(event) => beginCornerDrag(event, corner as Corner)}
				onkeydown={(event) => handleCornerKey(event, corner as Corner)}
			></button>
		{/each}
	</div>
</div>

<style>
	.calibration {
		position: fixed;
		inset: 0;
		z-index: 1000;
		background: rgba(8, 13, 22, 0.94);
		color: #fff;
		display: block;
		font-size: 16px;
	}
	.calibration-panel {
		position: fixed;
		left: 50%;
		transform: translateX(-50%);
		width: min(680px, calc(100vw - 32px));
		max-height: min(34vh, 280px);
		overflow: auto;
		padding: 16px 20px;
		border: 1px solid #9fb4cc;
		border-radius: 14px;
		background: #111c2e;
		box-shadow: 0 8px 40px rgba(0, 0, 0, 0.45);
		z-index: 3;
		pointer-events: auto;
	}
	.top-panel { top: 12px; }
	.bottom-panel { bottom: 12px; }
	h1 { margin: 0 0 8px; font-size: 1.6rem; }
	p { margin: 8px 0; }
	.controls, .line-controls, .actions { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; margin-top: 16px; }
	.controls label { display: grid; gap: 4px; flex: 1 1 240px; }
	input[type='text'] { width: 100%; min-height: 48px; padding: 0 12px; }
	button { min-height: 48px; }
	.line-controls { align-items: center; }
	.line-controls input[type='range'] { flex: 1 1 220px; min-width: 180px; accent-color: #ffcf33; }
	.fine { min-width: 48px; padding: 0 12px; }
	.instruction { color: #d3dfef; }
	.preview { color: #ffdf70; font-variant-numeric: tabular-nums; }
	.status { color: #98e3b1; }
	.error { color: #ff9f9f; font-weight: 600; }
	.actions { justify-content: flex-end; align-items: center; }
	.calibration-stage { position: absolute; inset: 0; z-index: 2; pointer-events: none; }
	.ruler-line { position: absolute; left: 50%; top: 50%; z-index: 5; height: 12px; transform: translate(-50%, -50%); background: #ffcf33; box-shadow: 0 0 0 2px #121212; pointer-events: auto; touch-action: none; cursor: ew-resize; }
	.line-label { position: absolute; left: 50%; top: -34px; transform: translateX(-50%); color: #ffdf70; background: #111c2e; padding: 2px 8px; border-radius: 4px; white-space: nowrap; font-weight: 700; }
	.line-handle { position: absolute; top: -12px; min-width: 36px; width: 36px; height: 36px; min-height: 36px; padding: 0; border-radius: 50%; background: #fff; border: 3px solid #111; cursor: ew-resize; }
	.line-handle.left { left: -18px; }
	.line-handle.right { right: -18px; }
	.bounds-rectangle { position: absolute; border: 3px dashed #73e5ff; pointer-events: none; }
	.corner-marker { position: absolute; z-index: 6; width: 56px; height: 56px; min-width: 56px; min-height: 56px; padding: 0; transform: translate(-50%, -50%); border: 4px solid #fff; border-radius: 50%; background: #e11; box-shadow: 0 0 0 3px #111, 0 0 18px rgba(255, 255, 255, 0.9); pointer-events: auto; touch-action: none; cursor: move; }
	.corner-marker:focus-visible, .line-handle:focus-visible { outline: 4px solid #ffcf33; outline-offset: 3px; }
	@media (max-width: 600px) {
		.calibration-panel { width: calc(100vw - 16px); padding: 12px 14px; max-height: 36vh; }
		.calibration { font-size: 15px; }
	}
</style>
