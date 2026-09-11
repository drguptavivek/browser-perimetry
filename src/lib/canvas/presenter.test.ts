import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGeometry } from '../psychophysics/geometry';
import type { Trial } from '../psychophysics/types';
import { CanvasPresenter } from './presenter';
import type { FullscreenController } from './fullscreen';

interface FakeRunner {
	cfg: { protocol: { stimulus_duration_ms: number } };
	next: () => { type: 'trial'; trial: Trial } | { type: 'done' };
	report: (outcome: unknown) => void;
	abort: (reason: string) => void;
	reports: unknown[];
	abortReason: string | null;
}

function trial(xDeg = 0): Trial {
	return {
		seq: 1,
		kind: 'stimulus',
		pointId: 'P01',
		xDeg,
		yDeg: 0,
		contrast: 1,
		sizeDeg: 0.43,
		windowMs: 1500,
		isiMs: -1_000_000,
		passNumber: 1,
		classificationPass: 'screen1'
	};
}

function fakeCanvas(): HTMLCanvasElement {
	const ctx = {
		fillStyle: '',
		fillRect: vi.fn(),
		setTransform: vi.fn(),
		beginPath: vi.fn(),
		arc: vi.fn(),
		fill: vi.fn()
	} as unknown as CanvasRenderingContext2D;
	return {
		style: {} as CSSStyleDeclaration,
		width: 0,
		height: 0,
		getContext: vi.fn(() => ctx),
		getBoundingClientRect: () => ({ width: 1024, height: 768, top: 0, left: 0, right: 1024, bottom: 768 } as DOMRect)
	} as unknown as HTMLCanvasElement;
}

function fakeRunner(nextTrial: Trial): FakeRunner {
	let asked = false;
	const runner: FakeRunner = {
		cfg: { protocol: { stimulus_duration_ms: 200 } },
		next: () => {
			if (!asked) {
				asked = true;
				return { type: 'trial', trial: nextTrial };
			}
			return { type: 'done' };
		},
		report: vi.fn(),
		abort: vi.fn((reason: string) => { runner.abortReason = reason; }),
		reports: [],
		abortReason: null
	};
	runner.report = (outcome: unknown) => runner.reports.push(outcome);
	return runner;
}

function setupDom(): { frames: ((time: number) => void)[]; canvas: HTMLCanvasElement; restore: () => void } {
	const frames: ((time: number) => void)[] = [];
	const listeners = new Map<string, Set<EventListener>>();
	const fakeWindow = {
		innerWidth: 1024,
		innerHeight: 768,
		devicePixelRatio: 1,
		visualViewport: { scale: 1 },
		addEventListener: (name: string, listener: EventListener) => (listeners.get(name) ?? (listeners.set(name, new Set()), listeners.get(name)!)).add(listener),
		removeEventListener: (name: string, listener: EventListener) => listeners.get(name)?.delete(listener)
	};
	const fakeDocument = {
		hidden: false,
		fullscreenEnabled: false,
		fullscreenElement: null,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	};
	vi.stubGlobal('window', fakeWindow);
	vi.stubGlobal('document', fakeDocument);
	vi.stubGlobal('requestAnimationFrame', (cb: (time: number) => void) => { frames.push(cb); return frames.length; });
	vi.stubGlobal('cancelAnimationFrame', vi.fn());
	const canvas = fakeCanvas();
	return { frames, canvas, restore: () => vi.unstubAllGlobals() };
}

const fullscreen: FullscreenController = {
	status: 'unavailable',
	request: async () => 'unavailable',
	onChange: () => () => undefined,
	exit: async () => undefined,
	dispose: () => undefined
};

describe('CanvasPresenter geometry guard', () => {
	afterEach(() => vi.restoreAllMocks());

	it('does not report a trial as a miss after a mid-trial resize', () => {
		const dom = setupDom();
		const runner = fakeRunner(trial());
		const presenter = new CanvasPresenter({ canvas: dom.canvas, runner: runner as never, geom: computeGeometry({ diagonalIn: 23.8, cssWidth: 1024, cssHeight: 768, dpr: 1 }), gamma: 2.2, fixationTarget: 'standard', estimatedTrials: 1, fullscreen });
		presenter.start();
		dom.frames.shift()!(1000); // begin showing
		(window as unknown as { innerWidth: number }).innerWidth = 800;
		dom.frames.shift()!(1016); // geometry guard aborts before report
		expect(runner.abortReason).toBe('geometry_changed');
		expect(runner.reports).toHaveLength(0);
		dom.restore();
	});

	it('refuses a stimulus that cannot fit the calibrated drawable rectangle', () => {
		const dom = setupDom();
		const runner = fakeRunner(trial(80));
		const presenter = new CanvasPresenter({ canvas: dom.canvas, runner: runner as never, geom: computeGeometry({ diagonalIn: 23.8, cssWidth: 1024, cssHeight: 768, dpr: 1 }), gamma: 2.2, fixationTarget: 'standard', estimatedTrials: 1, fullscreen });
		presenter.start();
		dom.frames.shift()!(1000);
		expect(runner.abortReason).toBe('geometry_changed');
		expect(runner.reports).toHaveLength(0);
		dom.restore();
	});

	it('includes the measured offset in frame interval telemetry', () => {
		const dom = setupDom();
		const runner = fakeRunner(trial());
		const presenter = new CanvasPresenter({ canvas: dom.canvas, runner: runner as never, geom: computeGeometry({ diagonalIn: 23.8, cssWidth: 1024, cssHeight: 768, dpr: 1 }), gamma: 2.2, fixationTarget: 'standard', estimatedTrials: 1, fullscreen });
		presenter.start();
		dom.frames.shift()!(1000); // onset
		dom.frames.shift()!(1016); // visible frame sample
		dom.frames.shift()!(1200); // offset; final interval is 184 ms
		dom.frames.shift()!(2701); // response window closes
		const outcome = runner.reports[0] as { offsetMs: number; framesShown: number; frameIntervalMeanMs: number; frameIntervalMaxMs: number };
		expect(outcome.offsetMs).toBe(1200);
		expect(outcome.framesShown).toBe(2);
		expect(outcome.frameIntervalMeanMs).toBeCloseTo(100, 8);
		expect(outcome.frameIntervalMaxMs).toBe(184);
		dom.restore();
	});
});
