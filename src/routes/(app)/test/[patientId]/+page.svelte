<script lang="ts">
	/**
	 * Test session wizard: ?step=eye -> check -> run -> main run itself walks the runner through
	 * demo -> anchor -> blindspot -> main internally (one full-screen canvas, see docs/ARCHITECTURE.md
	 * "Test-session data flow") -> result. ssr is off (+page.ts) since everything here needs a browser
	 * (Dexie, canvas, requestAnimationFrame, fullscreen).
	 *
	 * `?sim=1` swaps the human patient for a `SimulatedObserver` that answers through the same
	 * `input.ts` key-event path a real press would take (see `setupSimulation`), and exposes
	 * `window.__perimetry` once the test completes, so Playwright can measure real presentation
	 * timing end to end without a human present.
	 */
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ulid } from 'ulid';

	import { createFullscreenController, type FullscreenController } from '#lib/canvas/fullscreen.js';
	import { CanvasPresenter, type PresenterState } from '#lib/canvas/presenter.js';
	import { measureRefreshHz } from '#lib/canvas/timing.js';
	import { t, tMessages } from '#lib/i18n/index.js';
	import type { Message } from '#lib/i18n/format.js';
	import { speak } from '#lib/i18n/audio.js';
	import { currentUser } from '#lib/offline/auth.js';
	import { getDevice, getKv, latestSessionCheckForDevice, setKv, getPatient, listTestsForPatient, saveDevice, saveSessionCheck, saveTestBundle } from '#lib/offline/store.js';
	import { syncNow } from '#lib/offline/sync.js';

	import { actionMessage } from '#lib/psychophysics/classification.js';
	import { interpretField } from '#lib/psychophysics/interpretation.js';
	import { computeGeometry, computeCalibratedGeometry, type ScreenGeometry } from '#lib/psychophysics/geometry.js';
	import { DEFAULT_CONFIG } from '#lib/psychophysics/config.js';
	import { hillDelta } from '#lib/psychophysics/screening.js';
	import { planDisplayGeometry } from '#lib/psychophysics/setup.js';
	import DisplayCalibrationEditor from '#lib/calibration/DisplayCalibration.svelte';
	import { currentDisplayFingerprint, refreshDisplayFingerprint, findMatchingProfile, loadDisplayProfiles, sameDisplay, saveDisplayProfile } from '#lib/calibration/profiles.js';
	import type { DisplayCalibration } from '#lib/calibration/types.js';
	import { expectedBlindSpot, fitGridToScreen, gridForVariant, type GridFit } from '#lib/psychophysics/grid.js';
	import { grossCheckPoints, screeningLevelsFromPresentations, type GrossCheckPoint, type PointLevel } from '#lib/psychophysics/indices.js';
	import { BACKGROUND_FRACTION, C_MAX_DEVICE, encode8, estimateGamma, type GammaEstimate } from '#lib/psychophysics/luminance.js';
	import { createRng, randomSeed } from '#lib/psychophysics/rng.js';
	import { TestRunner } from '#lib/psychophysics/runner.js';
	import { FIELDS, thresholdMap } from '#lib/psychophysics/fixtures/fields.js';
	import { SimulatedObserver } from '#lib/psychophysics/simulation/observer.js';
	import { PERSONAS, type PersonaName } from '#lib/psychophysics/simulation/personas.js';
	import GammaPatch from '#lib/canvas/GammaPatch.svelte';
	import { randomNoiseField, type FieldName } from '#lib/psychophysics/fixtures/fields.js';
	import FieldSummary, { type FieldSummaryResult } from '#lib/components/FieldSummary.svelte';
	import MapLegend from '#lib/components/MapLegend.svelte';
	import PointMap from '#lib/components/PointMap.svelte';
	import TierBadge from '#lib/components/TierBadge.svelte';
	import type { Eye, TestResult, Trial } from '#lib/psychophysics/types.js';

	import type {
		DeviceRecord,
		FixationTarget,
		PatientRecord,
		PointResultRow,
		PresentationRow,
		SessionCheckRecord,
		SpuriousResponseRow,
		TestBundle,
		TestRecord
	} from '#lib/domain.js';

	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	const patientId = $derived(data.patientId);

	type Step = 'eye' | 'check' | 'run' | 'result';
	const step = $derived(((page.url.searchParams.get('step') as Step | null) ?? 'eye') as Step);
	const simMode = page.url.searchParams.get('sim') === '1';
	/**
	 * Simulated-patient scenario (tests/README.md). `persona` picks response behaviour at the observer level
	 * (lapses, false positives, fixation instability, fatigue...), `field` the ground-truth visual field,
	 * `behaviour` a front-end driver that produces real key events the way a difficult patient would:
	 * constant_tapper, rhythmic, late, irritated, double_press, half_only (misunderstood instructions).
	 * `fast=1` shortens the inter-stimulus interval and response window (never the stimulus duration).
	 */
	const simScenario = {
		persona: (page.url.searchParams.get('persona') ?? 'ideal') as PersonaName,
		field: (page.url.searchParams.get('field') ?? 'normal') as FieldName,
		behaviour: page.url.searchParams.get('behaviour') ?? 'none',
		seed: Number(page.url.searchParams.get('seed') ?? 42),
		fast: page.url.searchParams.get('fast') === '1'
	};
	const simFast = simMode && simScenario.fast;
	/** Time scale for latencies and drivers in fast mode: a 1500 ms window becomes 400 ms. */
	const SIM_FAST_WINDOW_MS = 400;
	const SIM_FAST_ISI_MS = 80;
	const simTimeScale = simFast ? SIM_FAST_WINDOW_MS / 1500 : 1;
	const say = (key: string): Promise<void> => (simFast ? Promise.resolve() : speak(key));

	function goStep(next: Step): void {
		const url = new URL(page.url.href);
		url.searchParams.set('step', next);
		void goto(`${url.pathname}${url.search}`, { reset: false });
	}

	// -- patient + operator --
	let patient = $state<PatientRecord | null>(null);
	let loadingPatient = $state(true);
	let operatorUserId = $state('unknown');

	onMount(async () => {
		patient = (await getPatient(patientId)) ?? null;
		loadingPatient = false;
		const u = await currentUser();
		if (u) operatorUserId = u.user.userId;
		const priorTests = await listTestsForPatient(patientId);
		const today = new Date().toISOString().slice(0, 10);
		const odDoneToday = priorTests.some((rec) => rec.eye === 'OD' && rec.testDate === today && rec.completedAt);
		if (odDoneToday) eye = 'OS';
		const eyeParam = page.url.searchParams.get('eye');
		if (eyeParam === 'OD' || eyeParam === 'OS') eye = eyeParam; // the patient page's deep link chooses the eye
		if (simMode && (step === 'eye' || step === 'check')) await simAutoSetup();
		// A reload on the run or result step loses the in-memory session check: start the wizard again.
		if (!simMode && (step === 'run' || step === 'result') && !sessionCheck) goStep('eye');
		if (simMode && step === 'run' && !sessionCheck) await simAutoSetup();
	});

	/** `?sim=1`: complete the eye step and the device check with nominal values (gamma 2.2, all checks OK). */
	async function simAutoSetup(): Promise<void> {
		const eyeParam = page.url.searchParams.get('eye');
		if (eyeParam === 'OD' || eyeParam === 'OS') eye = eyeParam;
		occluderChecked = true;
		chinRestChecked = true;
		checklist = [true, true, true, true, true];
		existingDevice = (await getDevice()) ?? null;
		diagonalIn = existingDevice?.diagonalIn ?? 23.8;
		gammaResult = estimateGamma(Math.pow(0.5, 1 / 2.2), Math.pow(0.25, 1 / 2.2));
		gammaStage = 'done';
		darkStepsOk = true;
		angleOk = true;
		ambientOk = true;
		await finishCheck();
	}

	// -- step: eye --
	let nearCorrection = $state(false);
	let eye = $state<Eye>('OD');
	let fixationTarget = $state<FixationTarget>('standard');
	let selectedPattern = $state<'24-2' | '24-2-custom-central'>(DEFAULT_CONFIG.protocol.default_pattern as '24-2' | '24-2-custom-central');
	let calibration = $state<DisplayCalibration | null>(null);
	let displayProfiles = $state<DisplayCalibration[]>([]);
	let editingCalibration = $state(false);
	let editingProfile = $state<DisplayCalibration | null>(null);
	let setupError = $state('');
	let saveError = $state('');
	let grossDrawable = $state(false);
	let repeatOfTestId = $state<string | null>(null);
	let resultTestId = $state<string | null>(null);
	let recoveryUsed = $state(false);
	let setupReady = $state(false);
	let occluderChecked = $state(false);
	let chinRestChecked = $state(false);
	let testDate = $state(new Date().toISOString().slice(0, 10));

	const eyeStepComplete = $derived(occluderChecked && chinRestChecked && testDate.length > 0);

	// -- step: check --
	let existingDevice = $state<DeviceRecord | null>(null);
	let diagonalIn = $state<number | null>(null);
	let checklist = $state([false, false, false, false, false]);
	const checklistDone = $derived(checklist.every(Boolean));
	const diagonalConfirmed = $derived(simMode ? diagonalIn !== null && Number.isFinite(diagonalIn) && diagonalIn > 0 : calibration !== null);

	let measuredRefreshHz = $state<number | null>(null);


	let gammaStage = $state<'50' | '25' | 'done'>('50');
	// Start near the values a gamma-2.2 panel needs (0.5^(1/2.2), 0.25^(1/2.2)) so the first slide is short.
	let grey50 = $state(0.73);
	let grey25 = $state(0.53);
	let gammaSource = $state<'measured' | 'reused'>('measured');
	let previousCheck = $state<SessionCheckRecord | null>(null);
	let gammaAttempt = $state(1);
	let gammaResult = $state<GammaEstimate | null>(null);
	let gammaBlocked = $state(false);
	const currentGrey = $derived(gammaStage === '50' ? grey50 : grey25);
	function nudgeGamma(delta: number): void {
		if (gammaStage === '50') grey50 = Math.min(0.99, Math.max(0.01, +(grey50 + delta).toFixed(3)));
		else if (gammaStage === '25') grey25 = Math.min(0.99, Math.max(0.01, +(grey25 + delta).toFixed(3)));
	}
	/** After two failed matches: adopt the last passing calibration recorded for this device (same panel). */
	function reusePreviousGamma(): void {
		if (!previousCheck) return;
		gammaResult = { gamma1: previousCheck.gamma1, gamma2: previousCheck.gamma2, gammaUsed: previousCheck.gammaUsed, rejection: null };
		gammaSource = 'reused';
		gammaBlocked = false;
		gammaStage = 'done';
	}

	let darkStepsOk = $state<boolean | null>(null);
	let angleOk = $state<boolean | null>(null);
	let ambientOk = $state<boolean | null>(null);

	const gammaUsed = $derived(gammaResult && !gammaResult.rejection ? gammaResult.gammaUsed : 2.2);
	/** Five linear greys at or below the background (protocol 2.3); the panel must render them as distinct steps. */
	const DARK_STEP_LINEAR: readonly number[] = DEFAULT_CONFIG.protocol.device_check.dark_step_linear;
	const darkStepRgb = $derived(DARK_STEP_LINEAR.map((v) => encode8(v, gammaUsed)));
	/** The test background (`background_fraction`, linear) at the session gamma, so the stage is never black even before the first frame. */
	const bgRgb = $derived(encode8(BACKGROUND_FRACTION, gammaUsed));

	const checkComplete = $derived(
		checklistDone &&
			diagonalConfirmed &&
			gammaResult !== null &&
			gammaResult.rejection === null &&
			darkStepsOk === true &&
			angleOk !== null &&
			ambientOk === true
	);

	onMount(async () => {
		existingDevice = (await getDevice()) ?? null;
		displayProfiles = await loadDisplayProfiles();
		const fingerprint = await refreshDisplayFingerprint();
		const activeId = await getKv<string>('activeDisplayCalibrationId');
		const active = displayProfiles.find((p) => p.id === activeId && sameDisplay(p, fingerprint));
		calibration = active ?? findMatchingProfile(displayProfiles, fingerprint) ?? null;
		if (existingDevice && calibration) {
			previousCheck = (await latestSessionCheckForDevice(existingDevice.id, calibration.id)) ?? null;
		}
		setupReady = true;
		measuredRefreshHz = (await measureRefreshHz()).hz;
	});

	function onGammaSlide(e: Event): void {
		const v = Number((e.currentTarget as HTMLInputElement).value);
		if (gammaStage === '50') grey50 = v;
		else if (gammaStage === '25') grey25 = v;
	}

	function onGammaNext(): void {
		if (gammaStage === '50') {
			gammaStage = '25';
			return;
		}
		const est = estimateGamma(grey50, grey25);
		gammaResult = est;
		if (est.rejection) {
			if (gammaAttempt >= 2) {
				gammaBlocked = true;
			} else {
				gammaAttempt++;
				gammaStage = '50';
			}
		} else {
			gammaStage = 'done';
		}
	}

	let geom = $state<ScreenGeometry | null>(null);
	let gridFit = $state<GridFit | null>(null);
	/** Fewer fitted points than this and the panel cannot host a screening test at the protocol distance. */
	const MIN_GRID_POINTS = DEFAULT_CONFIG.protocol.setup.min_grid_points;
	let gridTooSmall = $state(false);
	let sessionCheck = $state<SessionCheckRecord | null>(null);
	let device = $state<DeviceRecord | null>(null);

	async function acceptCalibration(profile: DisplayCalibration): Promise<void> {
		try {
			calibration = await saveDisplayProfile(profile);
			await setKv('activeDisplayCalibrationId', profile.id);
			displayProfiles = await loadDisplayProfiles();
			editingCalibration = false;
			setupError = '';
			previousCheck = existingDevice ? (await latestSessionCheckForDevice(existingDevice.id, profile.id)) ?? null : null;
			gammaResult = null; gammaStage = '50'; gammaSource = 'measured';
			gammaAttempt = 1; gammaBlocked = false;
			if (step === 'run') { sessionCheck = null; goStep('check'); }
		} catch (error) { setupError = error instanceof Error ? error.message : t('operator.session.calibration_save_failed'); }
	}

	async function chooseDisplay(id: string): Promise<void> {
		const profile = displayProfiles.find((p) => p.id === id);
		if (!profile) return;
		if (!sameDisplay(profile, currentDisplayFingerprint())) {
			editingProfile = profile;
			editingCalibration = true;
			return;
		}
		calibration = profile;
		await setKv('activeDisplayCalibrationId', id);
		previousCheck = existingDevice ? (await latestSessionCheckForDevice(existingDevice.id, id)) ?? null : null;
		gammaResult = null; gammaStage = '50'; gammaSource = 'measured';
		gammaAttempt = 1; gammaBlocked = false;
	}

	function prepareGeometry(live: boolean): boolean {
		let centred: ScreenGeometry;
		if (simMode) {
			const density = computeGeometry({ diagonalIn: diagonalIn ?? 23.8, cssWidth: window.screen.width, cssHeight: window.screen.height, dpr: window.devicePixelRatio || 1 }).pxPerMm;
			centred = computeCalibratedGeometry({ cssWidth: window.innerWidth, cssHeight: window.innerHeight, dpr: window.devicePixelRatio || 1, pxPerMm: density, boundsPx: { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight } });
		} else {
			if (!calibration || !sameDisplay(calibration, currentDisplayFingerprint())) {
				setupError = t('operator.session.display_changed');
				return false;
			}
			const v = calibration.viewport;
			if (live && (v.cssWidth !== window.innerWidth || v.cssHeight !== window.innerHeight || v.dpr !== window.devicePixelRatio || (window.visualViewport?.scale ?? 1) !== 1)) {
				setupError = t('operator.session.area_changed');
				return false;
			}
			centred = computeCalibratedGeometry({ ...v, pxPerMm: calibration.pxPerMm, boundsPx: calibration.boundsPx });
		}
		const plan = planDisplayGeometry(eye, centred, selectedPattern !== '24-2');
		geom = plan.geom; gridFit = plan.fit; grossDrawable = plan.grossDrawable;
		gridTooSmall = gridFit.points.length < MIN_GRID_POINTS;
		if (gridTooSmall) { setupError = t('operator.check.grid_too_small'); return false; }
		if (repeatOfTestId && !grossDrawable) { setupError = t('operator.session.gross_grid_too_small'); return false; }
		return true;
	}

	async function finishCheck(): Promise<void> {
		if (!checkComplete || !patient || !gammaResult) return;
		setupError = '';
		if (!prepareGeometry(true) || !geom) return;
		const gamma = gammaResult;
		const cssWidth = window.screen.width;
		const cssHeight = window.screen.height;
		const dpr = window.devicePixelRatio || 1;
		const diagonalIn = Math.hypot(cssWidth, cssHeight) / geom.pxPerMm / 25.4;

		const savedDevice = await saveDevice({
			id: existingDevice?.id,
			siteId: patient.siteId,
			label: existingDevice?.label ?? navigator.platform ?? 'device',
			diagonalIn,
			cssWidth,
			cssHeight,
			dpr,
			platform: navigator.platform,
			userAgent: navigator.userAgent,
			measuredRefreshHz,
			createdAt: existingDevice?.createdAt ?? new Date().toISOString(),
			lastSeen: new Date().toISOString()
		});
		existingDevice = savedDevice;
		device = savedDevice;

		const check: SessionCheckRecord = {
			id: ulid(),
			deviceId: savedDevice.id,
			displayId: calibration?.id ?? null,
			technicianId: operatorUserId,
			gamma1: gamma.gamma1,
			gamma2: gamma.gamma2,
			gammaUsed: gamma.gammaUsed,
			gammaSource,
			darkStepsOk: darkStepsOk === true,
			angleOk: angleOk === true,
			ambientOk: ambientOk === true,
			timestamp: new Date().toISOString()
		};
		await saveSessionCheck(check);
		await setKv('lastSessionCheck', { id: check.id, timestamp: check.timestamp, gammaUsed: check.gammaUsed, gammaSource: check.gammaSource, deviceId: check.deviceId });
		sessionCheck = check;
		goStep('run');
	}

	// -- step: run --
	let canvasEl = $state<HTMLCanvasElement | null>(null);
	$effect(() => {
		if (simMode && step === 'run' && canvasEl && gridFit && sessionCheck && !started) void startTest();
	});
	let presenter: CanvasPresenter | null = null;
	let runner: TestRunner | null = null;
	let presenterState = $state<PresenterState | null>(null);
	let fullscreen: FullscreenController | null = null;
	let started = $state(false);
	let sessionStartedAt: string | null = null;
	let escArmed = $state(false);
	let escTimer: ReturnType<typeof setTimeout> | null = null;
	let restCountdown = $state<number | null>(null);
	let restTimer: ReturnType<typeof setInterval> | null = null;
	let unsubscribePresenter: (() => void) | null = null;
	let simStop: (() => void) | null = null;
	let result = $state<TestResult | null>(null);
	let resultEye = $state<Eye>('OD');
	/** Per-point screening level recovered from the completed run's presentations, for the result
	 * step's dB-equivalent numbers mode and `FieldSummary`'s deviation index (see `indices.ts`). */
	let resultLevels = $state<Map<string, PointLevel>>(new Map());
	let resultGross = $state<GrossCheckPoint[]>([]);
	let resultInterpretation = $state<Message[]>([]);
	let resultDurationS = $state<number | undefined>(undefined);
	let mapMode = $state<'symbols' | 'numbers'>('symbols');

	let activePhase = $state<string | null>(null);
	let activePause = $state<'fixation_losses' | 'false_positives' | null>(null);
	let activeRestOffer = $state(false);
	let lastHandledEvent: PresenterState['lastEvent'] = null;

	function phaseIntroKey(phase: string): string {
		switch (phase) {
			case 'demo':
				return 'patient.demo_intro';
			case 'gross':
				return 'patient.gross_intro';
			case 'anchor':
				return 'patient.anchor_intro';
			case 'blindspot':
				return 'patient.blindspot_intro';
			case 'main':
				return 'patient.main_intro';
			default:
				return 'patient.instruction_main';
		}
	}

	function setupSimulation(r: TestRunner, simEye: Eye, ageYears: number): { onTrialStart: (trial: Trial, onsetMs: number) => void; stop: () => void } {
		const rng = createRng(simScenario.seed);
		const field = simScenario.field === 'random_noise' ? randomNoiseField(createRng(simScenario.seed)) : (FIELDS[simScenario.field] ?? FIELDS.normal);
		const tm = thresholdMap(field, { eye: simEye, ageYears, fovealContrast: 0.15 });
		const bs = expectedBlindSpot(simEye);
		const persona = PERSONAS[simScenario.persona] ?? PERSONAS.ideal;
		const allPoints = gridForVariant(simEye, '24-2-custom-central');
		const observer = new SimulatedObserver(
			{
				logThresholdByPoint: tm.byPoint,
				fovealLogThreshold: tm.fovealLog,
				sigma: 0.12,
				falsePositiveRate: 0.02,
				lapseRate: 0.02,
				fixationLossRate: 0.05,
				latencyMeanMs: 380,
				latencySdMs: 90,
				offGridLogThreshold: tm.fovealLog + hillDelta(15, ageYears),
				blindSpot: { x: bs.x, y: bs.y, radius: 2.6 },
				logThresholdAt: (x, y) => {
					let best: { d: number; id: string } | null = null;
					for (const q of allPoints) {
						const d = Math.hypot(q.x - x, q.y - y);
						if (d <= 4.5 && (!best || d < best.d)) best = { d, id: q.id };
					}
					return best ? tm.byPoint.get(best.id) : undefined;
				},
				...persona.params
			},
			rng
		);
		const press = (): void => {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
		};
		const timers: ReturnType<typeof setTimeout>[] = [];
		const intervals: ReturnType<typeof setInterval>[] = [];
		const after = (ms: number, fn: () => void): void => {
			timers.push(setTimeout(fn, ms));
		};
		const behaviour = simScenario.behaviour;
		if (behaviour === 'constant_tapper') intervals.push(setInterval(press, 350 * simTimeScale));
		if (behaviour === 'rhythmic') intervals.push(setInterval(press, 2000 * simTimeScale));
		let trialIndex = 0;
		return {
			onTrialStart(trial: Trial): void {
				const i = trialIndex++;
				if (behaviour === 'constant_tapper' || behaviour === 'rhythmic') return; // drivers ignore the stimulus
				if (behaviour === 'half_only' && !(trial.contrast !== null && trial.xDeg > 0)) return; // misunderstood: reports the right side only
				if (behaviour === 'irritated' && i >= 40 && i < 60) {
					if (i === 59) for (let k = 0; k < 6; k++) after(k * 100 * simTimeScale, press); // burst of angry presses
					return;
				}
				// The presenter hands over the trial as presented (window already shortened in fast mode); the
				// observer decides against the protocol's nominal window and the delay is scaled afterwards.
				const nominalWindowMs = simFast ? Math.round(trial.windowMs / simTimeScale) : trial.windowMs;
				const latency = observer.respond(trial, nominalWindowMs);
				if (latency === null) return;
				let delay = latency;
				if (behaviour === 'late') delay += 1200;
				after(delay * simTimeScale, press);
				if (behaviour === 'double_press') after((delay + 150) * simTimeScale, press);
				if (observer.spuriousPress()) after((trial.windowMs + 100) * simTimeScale, press);
			},
			stop(): void {
				for (const t of timers) clearTimeout(t);
				for (const iv of intervals) clearInterval(iv);
			}
		};
	}

	async function startTest(): Promise<void> {
		if (!canvasEl || !geom || !gridFit || !patient || !sessionCheck) return;
		setupError = '';
		if (!simMode && !prepareGeometry(true)) return;
		started = true;
		fullscreen?.dispose();
		fullscreen = createFullscreenController();
		// Real tests keep the calibrated viewport mode. Fullscreen is selected during display setup,
		// before ruler/corner measurements, so starting a test cannot change their coordinate system.
		const needsFullscreen = simMode;
		if (needsFullscreen) await Promise.race([fullscreen.request(), new Promise<void>((resolve) => setTimeout(resolve, 1500))]);
		await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
		if (!prepareGeometry(true) || !geom || !gridFit) { started = false; return; }

		runner = new TestRunner({
			eye,
			ageYears: patient.age,
			points: gridFit.points,
			gridVariant: gridFit.variant,
			omittedPoints: gridFit.omitted,
			angleOk: angleOk === true,
			grossDrawable,
			startWithGross: repeatOfTestId !== null,
			gamma: sessionCheck.gammaUsed,
			// An explicit sim seed fixes the trial order too; +1 keeps it from sharing the observer's random stream.
			seed: simMode && page.url.searchParams.has('seed') ? simScenario.seed + 1 : randomSeed()
		});

		const sim = simMode ? setupSimulation(runner, eye, patient.age) : null;
		simStop = sim?.stop ?? null;
		const estimatedTrials = gridFit.points.length * 2 + 40;

		presenter = new CanvasPresenter({
			canvas: canvasEl,
			runner,
			geom,
			gamma: sessionCheck.gammaUsed,
			fixationTarget,
			estimatedTrials,
			fullscreen,
			isGeometryValid: () => simMode || !!calibration && sameDisplay(calibration, currentDisplayFingerprint()),
			onTrialStart: sim?.onTrialStart,
			transformTrial: simFast ? (t) => ({ ...t, isiMs: SIM_FAST_ISI_MS, windowMs: Math.round(t.windowMs * simTimeScale) }) : undefined
		});

		sessionStartedAt = new Date().toISOString();
		unsubscribePresenter = presenter.state.subscribe((s) => {
			presenterState = s;
			handlePresenterEvent(s);
		});
		window.addEventListener('keydown', onOperatorKeydown);
		presenter.start();
		if (simMode || !needsFullscreen) presenter.continueWithoutFullscreen(); // no user gesture in automated runs

		if (simMode) {
			(window as unknown as { __perimetry?: unknown }).__perimetry = { presentations: runner.presentations, result: null, scenario: simScenario };
		}
	}

	function handlePresenterEvent(s: PresenterState): void {
		if (s.lastEvent === lastHandledEvent) return;
		lastHandledEvent = s.lastEvent;
		const ev = s.lastEvent;
		if (!ev) return;
		if (ev.type === 'phase') {
			activePhase = ev.phase;
			void say(phaseIntroKey(ev.phase)).then(() => {
				activePhase = null;
				presenter?.phaseAudioDone();
			});
		} else if (ev.type === 'pause') {
			activePause = ev.reason;
			void say(ev.reason === 'fixation_losses' ? 'patient.pause_fixation' : 'patient.pause_fp').then(() => {
				// Simulated runs have no operator: replay is instantaneous and the test resumes by itself.
				if (simMode) setTimeout(() => onResumeFromPause(), simFast ? 200 : 1000);
			});
		} else if (ev.type === 'rest_offer') {
			activeRestOffer = true;
			void say('patient.rest_offer');
			if (simMode) {
				activeRestOffer = false;
				presenter?.declineRest();
			}
		} else if (ev.type === 'done') {
			void say('patient.done').then(() => void finishTest());
		} else if (ev.type === 'aborted') {
			// Operator abort (Esc twice) or an unrecoverable error: keep the telemetry, score as RETEST.
			void finishTest();
		}
	}

	function onOperatorKeydown(e: KeyboardEvent): void {
		if (e.key !== 'Escape') return;
		if (escArmed) {
			escArmed = false;
			if (escTimer) clearTimeout(escTimer);
			presenter?.abort('operator');
		} else {
			escArmed = true;
			escTimer = setTimeout(() => (escArmed = false), 2000);
		}
	}

	function onResumeFromPause(): void {
		activePause = null;
		presenter?.resumeFromPause();
	}

	function onDeclineRest(): void {
		activeRestOffer = false;
		presenter?.declineRest();
	}

	function onTakeRest(): void {
		activeRestOffer = false;
		restCountdown = 10;
		restTimer = setInterval(() => {
			if (restCountdown === null) return;
			restCountdown -= 1;
			if (restCountdown <= 0) {
				if (restTimer) clearInterval(restTimer);
				restTimer = null;
				restCountdown = null;
				presenter?.finishRest();
			}
		}, 1000);
	}

	let finishing = false;
	async function finishTest(): Promise<void> {
		if (!runner || !patient || !sessionCheck || !device || !geom || !sessionStartedAt) return;
		if (finishing) return; // 'done' and an operator abort can both arrive; the bundle is written once
		finishing = true;
		const r = runner.result();
		result = r;
		resultEye = eye;
		resultLevels = screeningLevelsFromPresentations(runner.presentations);
		resultGross = grossCheckPoints(runner.presentations);
		resultInterpretation = interpretField({ eye, points: runner.opts.points, results: r.points, clusters: r.clusters, presentations: runner.presentations, abortReason: r.abortReason, anchorStatus: r.anchorStatus }).messages;
		const completedAt = new Date().toISOString();
		const durationS = (new Date(completedAt).getTime() - new Date(sessionStartedAt).getTime()) / 1000;
		resultDurationS = durationS;
		const testId = ulid();

		const test: TestRecord = {
			id: testId,
			patientId: patient.id,
			testDate,
			technicianId: operatorUserId,
			deviceId: device.id,
			sessionCheckId: sessionCheck.id,
			eye,
			nearCorrection,
			fixationTarget,
			gridVariant: r.gridVariant,
			omittedPoints: r.omittedPoints,
			repeatOfTestId,
			displayGeometry: { projection: 'stationary-eye-ray-plane-v1', calibrationId: simMode ? 'simulation' : calibration!.id, displayLabel: simMode ? 'Simulated display' : calibration!.label, calibratedAt: simMode ? sessionStartedAt : calibration!.calibratedAt, referenceLengthMm: DEFAULT_CONFIG.protocol.setup.reference_length_mm, pxPerMm: geom.pxPerMm, cssWidth: geom.cssWidth, cssHeight: geom.cssHeight, dpr: geom.dpr, boundsPx: geom.boundsPx!, eyeProjectionPx: geom.eyeProjectionPx, fixationPx: geom.centerPx, gazeYawDeg: geom.gazeYawDeg, grossDrawable },
			viewingDistanceMm: geom.viewingDistanceMm,
			backgroundFraction: BACKGROUND_FRACTION,
			cMaxDevice: C_MAX_DEVICE,
			cF: r.cF,
			anchorStatus: r.anchorStatus,
			anchorPresentations: r.anchorPresentations,
			blindSpotXy: r.blindSpotXY,
			blindSpotStatus: r.blindSpotStatus,
			reliable: r.reliability.reliable,
			flCount: r.reliability.flCount,
			flTotal: r.reliability.flTotal,
			fpCount: r.reliability.fpCount,
			fpTotal: r.reliability.fpTotal,
			fnCount: r.reliability.fnCount,
			fnTotal: r.reliability.fnTotal,
			pauses: r.reliability.pauses,
			abortReason: r.abortReason,
			grossField: r.grossField,
			rangeLimited: r.rangeLimited,
			fullscreenStatus: presenterState?.fullscreenStatus ?? 'unavailable',
			tier: r.tier,
			priority: r.tier === 'RED',
			durationS,
			appVersion: __APP_VERSION__,
			configVersion: r.configVersion,
			syncStatus: 'pending',
			startedAt: sessionStartedAt,
			completedAt
		};

		const presentations: PresentationRow[] = runner.presentations.map((p) => ({
			testId,
			seq: p.seq,
			kind: p.kind,
			pointId: p.pointId,
			xDeg: p.xDeg,
			yDeg: p.yDeg,
			xPx: p.xPx,
			yPx: p.yPx,
			contrast: p.contrast,
			rgbRendered: p.rgbRendered,
			onsetMs: p.onsetMs,
			offsetMs: p.offsetMs,
			framesShown: p.framesShown,
			frameIntervalMsMean: p.frameIntervalMeanMs,
			frameIntervalMsMax: p.frameIntervalMaxMs,
			stimulusDiameterDeg: p.sizeDeg,
			windowMs: p.windowMs,
			responseMs: p.responseMs,
			responseSource: p.responseSource,
			isiMs: p.isiMs,
			passNumber: p.passNumber,
			classificationPass: p.classificationPass
		}));
		const pointResults: PointResultRow[] = r.points.map((p) => ({ testId, ...p }));
		const spurious: SpuriousResponseRow[] = runner.spurious.map((s) => ({ testId, ...s }));

		const bundle: TestBundle = { test, presentations, pointResults, spurious };
		// Geometry is reactive page state; IndexedDB requires plain structured-cloneable values.
		try { await saveTestBundle($state.snapshot(bundle)); } catch (error) {
			saveError = error instanceof Error ? error.message : t('operator.session.save_failed');
			finishing = false;
			return;
		}
		saveError = '';
		resultTestId = testId;
		if (repeatOfTestId) recoveryUsed = true;
		void syncNow();

		if (simMode) {
			simStop?.();
			(window as unknown as { __perimetry?: unknown }).__perimetry = { presentations: runner.presentations, result: r, scenario: simScenario };
		}

		cleanupRunStep();
		presenter?.stop();
		goStep('result');
	}

	function cleanupRunStep(): void {
		window.removeEventListener('keydown', onOperatorKeydown);
		unsubscribePresenter?.();
		unsubscribePresenter = null;
		if (restTimer) clearInterval(restTimer);
		restTimer = null;
		if (escTimer) clearTimeout(escTimer);
		escTimer = null;
	}

	onDestroy(() => {
		cleanupRunStep();
		presenter?.stop();
	});

	async function startGrossRecovery(): Promise<void> {
		if (!resultTestId || recoveryUsed || repeatOfTestId) return;
		const prior = await listTestsForPatient(patientId);
		if (prior.some((p) => p.repeatOfTestId === resultTestId)) { recoveryUsed = true; return; }
		repeatOfTestId = resultTestId;
		resetRun();
		goStep('run');
	}

	function resetRun(): void {
		presenter?.stop(); cleanupRunStep();
		result = null; presenter = null; runner = null; presenterState = null; started = false; finishing = false;
		sessionStartedAt = null; lastHandledEvent = null; activePhase = null; activePause = null; activeRestOffer = false;
	}

	function continueOtherEye(): void {
		resetRun();
		repeatOfTestId = null; resultTestId = null; recoveryUsed = false;
		result = null;
		resultLevels = new Map();
		resultDurationS = undefined;
		presenter = null;
		runner = null;
		presenterState = null;
		started = false;
		sessionStartedAt = null;
		gridFit = null;
		geom = null;
		eye = eye === 'OD' ? 'OS' : 'OD';
		goStep('eye');
	}

	// -- step: result --
	/** Adapts the live `TestResult` to the shape `FieldSummary` expects (shared with the report page,
	 * which builds the same shape from a stored `TestRecord` instead). */
	const resultSummary = $derived<FieldSummaryResult | null>(
		result && {
			points: result.points,
			clusters: result.clusters,
			reliability: result.reliability,
			tier: result.tier,
			abortReason: result.abortReason,
			grossField: result.grossField,
			cF: result.cF,
			cMaxDevice: C_MAX_DEVICE,
			anchorStatus: result.anchorStatus,
			anchorPresentations: result.anchorPresentations,
			blindSpotXY: result.blindSpotXY,
			blindSpotStatus: result.blindSpotStatus,
			rangeLimited: result.rangeLimited,
			gridVariant: result.gridVariant,
			omittedPoints: result.omittedPoints
		}
	);	const resultSummaryWithGross = $derived(resultSummary ? { ...resultSummary, gross: resultGross } : null);

</script>

{#if saveError}<div class="save-error" role="alert">{t('operator.session.not_saved', { message: saveError })}<button type="button" onclick={() => void finishTest()}>{t('operator.session.retry_saving')}</button></div>{/if}
{#if editingCalibration}
	<DisplayCalibrationEditor initial={editingProfile} oncomplete={(profile) => void acceptCalibration(profile)} oncancel={() => (editingCalibration = false)} />
{/if}
{#if loadingPatient}
	<p class="wizard-status">{t('common.loading')}</p>
{:else if !patient}
	<p class="wizard-status">{t('op.patient.notFound')}</p>
{:else if step === 'eye'}
	<section class="wizard-step">
		<h1>{t('operator.eye.title')}</h1>
		<p>{t('operator.eye.subtitle')}</p>
		<p class="patient-summary">{patient.name} &middot; {t('op.patient.uhid')} {patient.uhid} &middot; {t('op.patient.ageYears', { age: patient.age })}</p>

		<label class="control"><input type="checkbox" bind:checked={nearCorrection} /> {t('operator.eye.near_correction')}</label>

		<fieldset>
			<legend>{t('operator.session.eye')}</legend>
			<label class="control"><input type="radio" name="eye" value="OD" bind:group={eye} /> {t('operator.eye.eye_od')}</label>
			<label class="control"><input type="radio" name="eye" value="OS" bind:group={eye} /> {t('operator.eye.eye_os')}</label>
		</fieldset>

		<label class="control field">{t('operator.session.protocol')}
			<select data-testid="test-pattern" bind:value={selectedPattern}>
				<option value="24-2">{t('operator.session.protocol_primary')}</option>
				<option value="24-2-custom-central">{t('operator.session.protocol_central')}</option>
			</select>
		</label>
		<p class="hint">{t('operator.session.central_note')}</p>
		<fieldset>
			<legend>{t('operator.session.fixation')}</legend>
			<label class="control"
				><input type="radio" name="fixation" value="standard" bind:group={fixationTarget} /> {t('operator.eye.fixation_standard')}</label
			>
			<label class="control"
				><input type="radio" name="fixation" value="large" bind:group={fixationTarget} /> {t('operator.eye.fixation_large')}</label
			>
		</fieldset>

		<label class="control"><input type="checkbox" bind:checked={occluderChecked} /> {t('operator.eye.checklist_occluder')}</label>
		<label class="control"><input type="checkbox" bind:checked={chinRestChecked} /> {t('operator.eye.checklist_chin_rest')}</label>

		<label class="control field">
			{t('operator.eye.test_date_label')}
			<input type="date" bind:value={testDate} />
		</label>

		<button type="button" class="primary" disabled={!eyeStepComplete} onclick={() => goStep('check')}>
			{t('operator.eye.continue')}
		</button>
	</section>
{:else if step === 'check'}
	<section class="wizard-step">
		<h1>{t('operator.check.title')}</h1>

		{#each [0, 1, 2, 3, 4] as i (i)}
			<label class="control">
				<input type="checkbox" data-testid={`check-item-${i + 1}`} bind:checked={checklist[i]} />
				{t(`operator.check.item${i + 1}`)}
			</label>
		{/each}

		<div class="check-block" data-testid="display-setup">
			<h2>{t('operator.calibration.title')}</h2>
			{#if calibration}
				<p data-testid="saved-display">{t('operator.session.saved_display_status', { label: calibration.label, date: calibration.calibratedAt.slice(0, 10) })}</p>
			{:else if setupReady}<p>{t('operator.session.calibrate_once')}</p>{/if}
			{#if displayProfiles.length}
				<label>{t('operator.session.saved_display')} <select data-testid="display-profile" value={calibration?.id ?? ''} onchange={(e) => void chooseDisplay(e.currentTarget.value)}><option value="" disabled>{t('operator.session.select_display')}</option>{#each displayProfiles as profile (profile.id)}<option value={profile.id}>{profile.label}</option>{/each}</select></label>
			{/if}
			<button type="button" data-testid="calibrate-display" onclick={() => { editingProfile = calibration; editingCalibration = true; }}>{calibration ? t('operator.session.update_calibration') : t('operator.session.calibrate_display')}</button>
			<button type="button" data-testid="change-display" onclick={() => { editingProfile = null; editingCalibration = true; }}>{t('operator.session.change_display')}</button>
			<p class="hint">{t('operator.session.profile_note')}</p>
			{#if setupError}<p class="error" role="alert">{setupError}</p>{/if}
		</div>

		{#if checklistDone && diagonalConfirmed}
			<div class="check-block">
				<h2>{t('operator.check.gamma_title')}</h2>
				{#if gammaBlocked}
					<p class="error">{t('operator.check.gamma_failed')}</p>
					{#if previousCheck}
						<button type="button" data-testid="gamma-reuse" onclick={reusePreviousGamma}>{t('operator.check.gamma_reuse')}</button>
						<p class="hint">{t('operator.check.gamma_reuse_detail', { gamma: previousCheck.gammaUsed.toFixed(2), date: previousCheck.timestamp.slice(0, 10) })}</p>
					{/if}
					<button type="button" data-testid="gamma-restart" onclick={() => { gammaBlocked = false; gammaAttempt = 1; gammaStage = '50'; gammaResult = null; }}>{t('operator.check.gamma_next')}</button>
				{:else if gammaStage !== 'done'}
					<p>{gammaStage === '50' ? t('operator.check.gamma_instructions_50') : t('operator.check.gamma_instructions_25')}</p>
					<div class="gamma-patches">
						<GammaPatch grey={currentGrey} density={gammaStage === '50' ? 2 : 4} sizePx={280} />
					</div>
					<label class="control field gamma-slider-field">
						{t('operator.check.gamma_slider_label')}
						<input
							type="range"
							min="0.01"
							max="0.99"
							step="0.002"
							data-testid="gamma-slider"
							value={currentGrey}
							oninput={onGammaSlide}
						/>
					</label>
					<div class="gamma-fine">
						<button type="button" data-testid="gamma-minus" onclick={() => nudgeGamma(-0.002)} aria-label={t('operator.session.darker')}>−</button>
						<span>{currentGrey.toFixed(3)}</span>
						<button type="button" data-testid="gamma-plus" onclick={() => nudgeGamma(0.002)} aria-label={t('operator.session.lighter')}>+</button>
					</div>
					<p class="hint">{t('operator.check.gamma_hint')}</p>
					{#if gammaResult?.rejection}
						<p class="error">{t('operator.check.gamma_retry')}</p>
					{/if}
					<button type="button" data-testid="gamma-next" onclick={onGammaNext}>{t('operator.check.gamma_next')}</button>
				{:else}
					<p>&#10003;</p>
				{/if}
			</div>
		{/if}

		{#if gammaResult && !gammaResult.rejection}
			<div class="check-block">
				<h2>{t('operator.check.dark_steps_title')}</h2>
				<p>{t('operator.check.dark_steps_instructions')}</p>
				<div class="dark-steps-row">
					{#each darkStepRgb as v (v)}
						<div class="dark-step-swatch" style={`background: rgb(${v}, ${v}, ${v})`}></div>
					{/each}
				</div>
				{#if darkStepsOk === false}
					<p class="error">{t('operator.check.dark_steps_failed')}</p>
				{/if}
				<button type="button" data-testid="dark-steps-ok" onclick={() => (darkStepsOk = true)}>
					{t('operator.check.dark_steps_confirm')}
				</button>
				<button type="button" onclick={() => (darkStepsOk = false)}>{t('common.no')}</button>
			</div>
		{/if}

		{#if darkStepsOk}
			<div class="check-block">
				<h2>{t('operator.check.angle_title')}</h2>
				<p>{t('operator.check.angle_instructions')}</p>
				<button type="button" data-testid="angle-ok" onclick={() => (angleOk = true)}>{t('operator.check.angle_ok')}</button>
				<button type="button" data-testid="angle-not-ok" onclick={() => (angleOk = false)}>{t('operator.check.angle_not_ok')}</button>
			</div>
		{/if}

		{#if angleOk !== null}
			<div class="check-block">
				<h2>{t('operator.check.ambient_title')}</h2>
				<p>{t('operator.check.ambient_instructions')}</p>
				<button type="button" data-testid="ambient-ok" onclick={() => (ambientOk = true)}>{t('operator.check.ambient_ok')}</button>
			</div>
		{/if}

		{#if gridTooSmall}

			<p class="error" data-testid="grid-too-small">{t('operator.check.grid_too_small')}</p>

		{/if}

		<button type="button" class="primary" data-testid="check-done" disabled={!checkComplete} onclick={finishCheck}>
			{t('operator.check.done')}
		</button>
	</section>
{:else if step === 'run'}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="run-stage" oncontextmenu={(e) => e.preventDefault()}>
		<canvas data-testid="test-canvas" bind:this={canvasEl} style={`background: rgb(${bgRgb}, ${bgRgb}, ${bgRgb})`}></canvas>

		{#if !started}
			<div class="setup-preview" data-testid="coverage-preview">
				{#if gridFit && geom}
					<p><strong>{gridFit.variant}</strong> · {t('operator.session.coverage', { count: gridFit.points.length, w: geom.widthMm.toFixed(0), h: geom.heightMm.toFixed(0) })}</p>
					{#if Math.abs(geom.gazeYawDeg) < 1e-6}
						<p>{t('operator.session.fixation_centred')}</p>
					{:else}
						<p>{t(eye === 'OD' ? 'operator.session.fixation_offset_left' : 'operator.session.fixation_offset_right', { degrees: Math.abs(geom.gazeYawDeg).toFixed(1) })}</p>
					{/if}
					<p>{t('operator.session.position_eye', { cm: (DEFAULT_CONFIG.protocol.viewing_distance_mm / 10).toFixed(0), tolerance: (DEFAULT_CONFIG.protocol.setup.viewing_distance_tolerance_mm / 10).toFixed(0) })}</p>
					{#if gridFit.omitted.length}<p class="warning">{t('operator.session.reduced_field', { locations: gridFit.omitted.join(', ') })}</p>{/if}
					{#if !grossDrawable}<p>{t('operator.session.gross_not_drawable')}</p>{/if}
				{/if}
				{#if repeatOfTestId}<p>{t('operator.session.recovery_intro')}</p>{/if}
				{#if setupError}<p class="error" role="alert">{setupError}</p><button type="button" onclick={() => { started = false; goStep('check'); }}>{t('operator.session.update_setup')}</button>{/if}
			</div>
			<button type="button" class="overlay-button" data-testid="test-start" onclick={startTest}>
				{t('operator.run.start')}
			</button>
		{/if}

		{#if presenterState}
			<div class="hud">
				<progress value={presenterState.progress} max="1"></progress>
				<span>{presenterState.trialsDone} / {presenterState.estimatedTrials}</span>
			</div>
		{/if}

		{#if activePhase}
			<div class="caption">{t(phaseIntroKey(activePhase))}</div>
		{/if}

		{#if presenterState?.pausedForFullscreen}
			<div class="overlay">
				<h2>{t('operator.run.fullscreen_lost_title')}</h2>
				<p>{t('operator.run.fullscreen_lost_body')}</p>
				<button type="button" onclick={() => fullscreen?.request()}>{t('operator.run.fullscreen_retry')}</button>
				<button type="button" onclick={() => presenter?.continueWithoutFullscreen()}>{t('operator.run.fullscreen_continue')}</button>
			</div>
		{/if}

		{#if activePause}
			<div class="overlay">
				<h2>{activePause === 'fixation_losses' ? t('operator.run.paused_fixation_title') : t('operator.run.paused_fp_title')}</h2>
				<p>{t('operator.run.paused_body')}</p>
				<button type="button" onclick={onResumeFromPause}>{t('operator.run.resume')}</button>
			</div>
		{/if}

		{#if activeRestOffer}
			<div class="overlay">
				<h2>{t('operator.run.rest_offer_title')}</h2>
				<p>{t('operator.run.rest_offer_body')}</p>
				<button type="button" onclick={onDeclineRest}>{t('operator.run.rest_decline')}</button>
				<button type="button" onclick={onTakeRest}>{t('operator.run.rest_take')}</button>
			</div>
		{/if}

		{#if restCountdown !== null}
			<div class="overlay">
				<p>{t('operator.run.rest_counting_down', { seconds: restCountdown })}</p>
			</div>
		{/if}

		{#if escArmed}
			<div class="overlay small">
				<p>{t('operator.run.abort_confirm_body')}</p>
			</div>
		{/if}
	</div>
{:else if step === 'result'}
	{#if result && resultSummary}
		<section class="wizard-step result-step">
			<h1>{t('operator.result.title')}</h1>
			<TierBadge tier={result.tier} testid="result-tier" />
			<p data-testid="result-action">{tMessages([actionMessage(result.tier, result.abortReason, result.grossField, result.anchorStatus)])}</p>

			{#if result.abortReason === 'gross_recheck'}
				<p class="warning">{t('operator.result.gross_recheck')} {result.grossField ? t(`operator.result.gross_field_${result.grossField}`) : ''}</p>
			{:else if result.abortReason === 'demo_failed'}
				<p class="warning" data-testid="result-gross-field">
					{t('operator.result.demo_failed_warning')}
					{#if result.grossField}
						{t(`operator.result.gross_field_${result.grossField}`)}
					{/if}
				</p>
			{:else if result.abortReason}
				<p class="warning">{t('operator.result.aborted_warning')}</p>
			{/if}

			<div class="row">
				<button
					type="button"
					class="secondary"
					data-testid="result-map-mode"
					onclick={() => (mapMode = mapMode === 'symbols' ? 'numbers' : 'symbols')}
				>
					{mapMode === 'symbols' ? t('operator.result.map_mode_toggle_numbers') : t('operator.result.map_mode_toggle_symbols')}
				</button>
			</div>
			<PointMap
				eye={resultEye}
				points={result.points}
				gridVariant={result.gridVariant}
				omitted={result.omittedPoints}
				blindSpotXy={result.blindSpotXY}
				blindSpotStatus={result.blindSpotStatus}
				levels={resultLevels}
				gross={resultGross}
				mode={mapMode}
				testid="result-point-map"
			/>
			<MapLegend gross={resultGross.length > 0} />
			<p class="interpretation" data-testid="result-interpretation">{tMessages(resultInterpretation)}</p>

			{#if resultSummaryWithGross}<FieldSummary result={resultSummaryWithGross} levels={resultLevels} durationS={resultDurationS} configVersion={result.configVersion} />{/if}

			{#if !repeatOfTestId && !recoveryUsed && grossDrawable && (result.tier === 'RETEST' || result.tier === 'RED' || result.rangeLimited || result.anchorStatus === 'high')}
				<button type="button" data-testid="gross-recovery" onclick={() => void startGrossRecovery()}>{t('operator.session.recovery_start')}</button>
			{/if}
			{#if repeatOfTestId}<p>{t('operator.session.recovery_done')}</p>{/if}
			<div class="actions">
				<button type="button" data-testid="result-next-eye" onclick={continueOtherEye}>{t('operator.result.next_eye')}</button>
				<button type="button" class="primary" data-testid="result-finish" onclick={() => goto('/')}>{t('operator.result.finish')}</button>
			</div>
		</section>
	{:else}
		<p class="wizard-status">{t('operator.session.no_result')}</p>
	{/if}
{/if}

<style>
	.save-error { position: fixed; z-index: 100; inset: 0 0 auto; padding: 1rem; background: #fff0ed; color: #801b13; }
	.setup-preview { position: absolute; z-index: 2; inset: 1rem 1rem auto; padding: 1rem; background: white; color: #17212b; max-height: 65vh; overflow: auto; }
	.wizard-step {
		max-width: 40rem;
		margin: 0 auto;
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.control {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 56px;
	}

	.control input[type='checkbox'],
	.control input[type='radio'] {
		width: 1.5rem;
		height: 1.5rem;
	}

	.field {
		flex-direction: column;
		align-items: flex-start;
	}

	button {
		min-height: 56px;
		min-width: 56px;
		padding: 0 1.25rem;
		font-size: 1rem;
		cursor: pointer;
	}

	button.primary {
		font-weight: 600;
	}

	.error {
		color: #b00020;
	}

	.warning {
		color: #9a6700;
	}

	.check-block {
		border-top: 1px solid #ccc;
		padding-top: 0.75rem;
	}

	.gamma-patches {
		display: flex;
		justify-content: center;
		margin: 1rem 0;
	}

	.gamma-slider-field {
		width: 100%;
	}
	.gamma-slider-field input[type='range'] {
		width: 100%;
		max-width: 100%;
		height: 56px;
		cursor: pointer;
	}
	.gamma-slider-field input[type='range']::-webkit-slider-thumb {
		width: 32px;
		height: 32px;
	}
	.gamma-fine {
		display: flex;
		gap: 1rem;
		align-items: center;
		justify-content: center;
		font-variant-numeric: tabular-nums;
	}
	.dark-steps-row {
		display: flex;
	}

	.dark-step-swatch {
		flex: 1;
		height: 4rem;
	}

	.run-stage {
		position: fixed;
		inset: 0;
		background: #000;
	}

	.run-stage canvas {
		display: block;
		width: 100%;
		height: 100%;
	}

	.overlay-button {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
	}

	.overlay {
		position: absolute;
		inset: 10% 15%;
		background: rgba(20, 20, 20, 0.95);
		color: #fff;
		padding: 1.5rem;
		border-radius: 0.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		align-items: flex-start;
		justify-content: center;
	}

	.overlay.small {
		inset: auto 10% 10% auto;
		padding: 0.75rem 1rem;
	}

	.hud {
		position: absolute;
		top: 0.5rem;
		left: 0.5rem;
		right: 0.5rem;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: #fff;
	}

	.hud progress {
		flex: 1;
	}

	.caption {
		position: absolute;
		bottom: 2rem;
		left: 10%;
		right: 10%;
		text-align: center;
		color: #fff;
		font-size: 1.25rem;
	}

	.result-step {
		max-width: 56rem;
	}

	.actions {
		display: flex;
		gap: 1rem;
	}
</style>
