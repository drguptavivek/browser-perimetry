import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type ConfigBundle } from './config';
import { computeCalibratedGeometry, computeGeometry, fitsOnScreen } from './geometry';
import { fitGridToScreen } from './grid';
import { planDisplayGeometry } from './setup';

/** A 16:9 FHD panel of the given diagonal, calibrated to its full visible area. */
function panel(diagonalIn: number) {
	const diagMm = diagonalIn * 25.4;
	const w = (diagMm * 16) / Math.hypot(16, 9);
	return computeCalibratedGeometry({ cssWidth: 1920, cssHeight: 1080, dpr: 1, pxPerMm: 1920 / w, boundsPx: { left: 0, top: 0, right: 1920, bottom: 1080 } });
}

describe('stationary display plan (protocol 1.6.0: centred fixation, 350 mm, 5 mm inner margin)', () => {
	it('fixation is centred on every panel and the inner margin travels with the geometry', () => {
		expect(DEFAULT_CONFIG.protocol.setup.max_gaze_yaw_deg).toBe(0);
		expect(DEFAULT_CONFIG.protocol.viewing_distance_mm).toBe(350);
		for (const diagonalIn of [13.3, 22, 23.5, 24, 27]) for (const eye of ['OD', 'OS'] as const) for (const central of [false, true]) {
			const base = panel(diagonalIn);
			const plan = planDisplayGeometry(eye, base, central);
			expect(plan.geom.gazeYawDeg).toBe(0);
			expect(plan.geom.centerPx).toEqual(plan.geom.eyeProjectionPx);
			expect(plan.geom.safetyMarginPx).toBeCloseTo(DEFAULT_CONFIG.protocol.setup.inner_margin_mm * base.pxPerMm, 9);
			for (const p of plan.fit.points) expect(fitsOnScreen(plan.geom, p.x, p.y, 0.43 / 2), `${diagonalIn}/${eye}/${p.id}`).toBe(true);
		}
	});

	it('23.5 inch and larger 16:9 panels host the full 54-point 24-2 with the margin; 22 inch loses the 21 degree rows', () => {
		for (const diagonalIn of [23.5, 24, 27]) {
			const plan = planDisplayGeometry('OD', panel(diagonalIn), false);
			expect(plan.fit.points.length, `${diagonalIn} inch`).toBe(54);
			expect(plan.grossDrawable).toBe(true);
		}
		const small = planDisplayGeometry('OD', panel(22), false);
		expect(small.fit.points.length).toBe(46);
		expect(small.fit.omitted.every((id) => Math.abs(small.fit.points.length) >= 0 && /^P/.test(id))).toBe(true);
		expect(small.fit.variant).toBe('24-2-reduced');
	});

	it('keeps every stimulus at least the inner margin away from the calibrated edge', () => {
		const base = panel(23.5);
		const plan = planDisplayGeometry('OD', base, false);
		const marginPx = DEFAULT_CONFIG.protocol.setup.inner_margin_mm * base.pxPerMm;
		const radiusPx = plan.geom.viewingDistanceMm * Math.tan(((0.43 / 2) * Math.PI) / 180) * base.pxPerMm;
		for (const p of plan.fit.points) {
			const px = plan.geom.viewingDistanceMm * Math.tan((p.x * Math.PI) / 180) * base.pxPerMm + plan.geom.eyeProjectionPx.x;
			const py = plan.geom.eyeProjectionPx.y - plan.geom.viewingDistanceMm * Math.tan((p.y * Math.PI) / 180) * base.pxPerMm;
			expect(px - radiusPx).toBeGreaterThanOrEqual(marginPx - 1e-6);
			expect(1920 - (px + radiusPx)).toBeGreaterThanOrEqual(marginPx - 1e-6);
			expect(py - radiusPx).toBeGreaterThanOrEqual(marginPx - 1e-6);
			expect(1080 - (py + radiusPx)).toBeGreaterThanOrEqual(marginPx - 1e-6);
		}
	});

	it('the offset path still works when a config allows it, preserving every centred drawable location', () => {
		const cfg: ConfigBundle = { ...DEFAULT_CONFIG, protocol: { ...DEFAULT_CONFIG.protocol, setup: { ...DEFAULT_CONFIG.protocol.setup, max_gaze_yaw_deg: 80 } } };
		for (const diagonalIn of [13.3, 24, 27]) for (const eye of ['OD', 'OS'] as const) {
			const base = computeGeometry({ diagonalIn, cssWidth: 1920, cssHeight: 1080, dpr: 1 });
			const before = fitGridToScreen(eye, base, undefined, undefined, false);
			const after = planDisplayGeometry(eye, base, false, cfg);
			for (const p of before.points) expect(after.fit.points.some((q) => q.id === p.id), `${diagonalIn}/${eye}/${p.id}`).toBe(true);
			expect(after.geom.gazeYawDeg * (eye === 'OD' ? -1 : 1)).toBeGreaterThan(0);
		}
	});

	it('does not offer a partial gross check on a small panel', () => {
		const base = computeGeometry({ diagonalIn: 13.3, cssWidth: 1920, cssHeight: 1080, dpr: 1 });
		const plan = planDisplayGeometry('OD', base, false);
		expect(plan.fit.variant).toBe('24-2-reduced');
		expect(plan.grossDrawable).toBe(false);
	});
});
