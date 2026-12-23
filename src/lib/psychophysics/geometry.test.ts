import { describe, expect, it } from 'vitest';
import { angularDiameterPx, computeCalibratedGeometry, computeGeometry, degToMm, degToPx, fitsOnScreen, withOptimalFixation, type ScreenSpec } from './geometry';
import { fitGridToScreen, gridForEye, gridForResults, gridForVariant, neighbourIds, expectedBlindSpot } from './grid';
import { DEFAULT_CONFIG } from './config';

const fhd = (diagonalIn: number): ScreenSpec => ({ diagonalIn, cssWidth: 1920, cssHeight: 1080, dpr: 1 });

describe('geometry', () => {
	it('uses the calibrated drawable rectangle and 15 cm reference-line scale', () => {
		const g = computeCalibratedGeometry({
			cssWidth: 1400,
			cssHeight: 900,
			dpr: 2,
			pxPerMm: 5,
			boundsPx: { left: 100, top: 50, right: 1300, bottom: 850 }
		});
		expect(g.widthMm).toBe(240);
		expect(g.heightMm).toBe(160);
		expect(g.eyeProjectionPx).toEqual({ x: 700, y: 450 });
		expect(g.centerPx).toEqual(g.eyeProjectionPx);
		expect(degToPx(g, 0, 0)).toEqual(g.centerPx);
		expect(g.diagonalIn).toBeCloseTo(Math.hypot(240, 160) / 25.4, 8);
	});

	it('projects off-centre gaze by rotating rays around the eye normal', () => {
		const g = computeGeometry(fhd(24));
		const shifted = { ...g, gazeYawDeg: -5, centerPx: degToPx({ ...g, gazeYawDeg: -5 }, 0, 0) };
		const fixation = degToPx(shifted, 0, 0);
		const point = degToPx(shifted, 20, 0);
		expect(fixation.x).toBeLessThan(shifted.eyeProjectionPx.x);
		expect(point.x).toBeGreaterThan(fixation.x);
		// The denominator from the ray-plane intersection makes this differ from a translated canvas.
		expect(point.x - shifted.eyeProjectionPx.x).not.toBeCloseTo(degToMm(20, g.viewingDistanceMm) * g.pxPerMm, 4);
	});

	it('finds the largest feasible nasal-side yaw independently for each eye', () => {
		const g = computeGeometry(fhd(24));
		const requiredOd = [
			...gridForEye('OD').map((p) => ({ x: p.x, y: p.y, sizeDeg: 0.43 })),
			{ x: 0, y: 0, sizeDeg: 3 }
		];
		const requiredOs = [
			...gridForEye('OS').map((p) => ({ x: p.x, y: p.y, sizeDeg: 0.43 })),
			{ x: 0, y: 0, sizeDeg: 3 }
		];
		const od = withOptimalFixation(g, 'OD', requiredOd, 0.43);
		const os = withOptimalFixation(g, 'OS', requiredOs, 0.43);
		expect(od.gazeYawDeg).toBeLessThan(0);
		expect(os.gazeYawDeg).toBeGreaterThan(0);
		expect(Math.abs(od.gazeYawDeg)).toBeCloseTo(Math.abs(os.gazeYawDeg), 5);
		for (const p of requiredOd) {
			expect(fitsOnScreen(od, p.x, p.y, (p.sizeDeg ?? 0.43) / 2)).toBe(true);
		}
		for (const p of requiredOs) {
			expect(fitsOnScreen(os, p.x, p.y, (p.sizeDeg ?? 0.43) / 2)).toBe(true);
		}
	});

	it('derives px/mm from the physical diagonal, not from reported pixels', () => {
		const g = computeGeometry(fhd(23.8));
		expect(g.widthMm).toBeCloseTo(526.85, 1);
		expect(g.heightMm).toBeCloseTo(296.35, 1);
		expect(g.pxPerMm).toBeCloseTo(1920 / 526.85, 3);
		// A scaled display reporting fewer CSS px has fewer px per mm; physical size is unchanged.
		const scaled = computeGeometry({ diagonalIn: 23.8, cssWidth: 1280, cssHeight: 720, dpr: 1.5 });
		expect(scaled.widthMm).toBeCloseTo(g.widthMm, 6);
		expect(scaled.pxPerMm).toBeCloseTo(g.pxPerMm * (1280 / 1920), 6);
	});

	it('converts visual angle to pixels with d*tan(theta) per axis, independently', () => {
		const g = computeGeometry(fhd(23.8));
		const p = degToPx(g, 10, -10);
		const mm = g.viewingDistanceMm * Math.tan((10 * Math.PI) / 180);
		expect(g.viewingDistanceMm).toBe(350); // protocol 1.6.0
		expect(p.x - g.centerPx.x).toBeCloseTo(mm * g.pxPerMm, 6);
		expect(p.y - g.centerPx.y).toBeCloseTo(mm * g.pxPerMm, 6); // +y up -> screen y down
		// Not radial: offset at (10, 10) is d*tan(10) on each axis, not d*tan(14.1) along the diagonal.
		const q = degToPx(g, 10, 10);
		expect(q.x - g.centerPx.x).toBeCloseTo(mm * g.pxPerMm, 6);
	});

	it('mirrors x between eyes: the same point id lands on opposite sides', () => {
		const g = computeGeometry(fhd(24));
		const od = gridForEye('OD').find((p) => p.id === 'P19')!; // nasal 27 deg
		const os = gridForEye('OS').find((p) => p.id === 'P19')!;
		expect(od.x).toBe(-27);
		expect(os.x).toBe(27);
		const pOd = degToPx(g, od.x, od.y);
		const pOs = degToPx(g, os.x, os.y);
		expect(pOd.x).toBeLessThan(g.centerPx.x);
		expect(pOs.x).toBeGreaterThan(g.centerPx.x);
		expect(pOd.y).toBe(pOs.y);
		expect(expectedBlindSpot('OD')).toEqual({ x: 15.5, y: -1.5 });
		expect(expectedBlindSpot('OS')).toEqual({ x: -15.5, y: -1.5 });
	});

	it('renders the stimulus at a constant pixel size at all eccentricities', () => {
		const g = computeGeometry(fhd(23.8));
		const d = angularDiameterPx(g, 0.43);
		expect(d).toBeCloseTo(2 * g.viewingDistanceMm * Math.tan((0.215 * Math.PI) / 180) * g.pxPerMm, 6);
		expect(d).toBeGreaterThan(9); // ~9.6 px on a 23.8" FHD panel at 350 mm (2.63 mm)
	});

	it('grid has 54 points with the right rows and nasal extension', () => {
		const pts = gridForEye('OD');
		expect(pts).toHaveLength(54);
		const count = (y: number) => pts.filter((p) => p.y === y).length;
		expect([count(21), count(15), count(9), count(3)]).toEqual([4, 6, 8, 9]);
		expect(pts.filter((p) => Math.abs(p.x) === 27).map((p) => p.y).sort()).toEqual([-3, 3]);
		expect(pts.filter((p) => Math.abs(p.x) === 27).every((p) => p.x < 0)).toBe(true); // nasal for OD
		expect(new Set(pts.map((p) => p.id)).size).toBe(54);
	});

	it('neighbourIds are 8-connected on the 6 degree lattice', () => {
		const pts = gridForEye('OD');
		const centre = pts.find((p) => p.x === -3 && p.y === 9)!;
		expect(neighbourIds(centre, pts)).toHaveLength(8);
		const nasal27 = pts.find((p) => p.x === -27 && p.y === 3)!;
		expect(neighbourIds(nasal27, pts).sort()).toEqual(
			pts.filter((p) => (p.x === -21 && Math.abs(p.y) === 3) || (p.x === -27 && p.y === -3) || (p.x === -21 && p.y === 9)).map((p) => p.id).sort()
		);
	});
});

describe('screen-fit rule', () => {
	it.each([
		[21.5, '24-2-reduced', 8],
		[22, '24-2', 0],
		[23.8, '24-2', 0],
		[24, '24-2', 0],
		[27, '24-2', 0]
	])('%s inch 16:9 panel at 350 mm -> %s with %i omitted', (diag, variant, omitted) => {
		const fit = fitGridToScreen('OD', computeGeometry(fhd(diag)), 0.43, DEFAULT_CONFIG.grid, false);
		expect(fit.variant).toBe(variant);
		expect(fit.omitted).toHaveLength(omitted);
		if (omitted) expect(fit.omitted.every((id) => Math.abs(gridForEye('OD').find((p) => p.id === id)!.y) === 21)).toBe(true);
		expect(fit.points.length + fit.omitted.length).toBe(52); // 54 less the two beside the blind spot
	});

	it('does not test the two points beside the blind spot, but still reads them from older tests', () => {
		for (const eye of ['OD', 'OS'] as const) {
			const fit = fitGridToScreen(eye, computeGeometry(fhd(24)));
			expect(fit.points).toHaveLength(62);
			expect([...fit.points.map((p) => p.id), ...fit.omitted]).not.toEqual(expect.arrayContaining(['P26']));
			expect([...fit.points.map((p) => p.id), ...fit.omitted]).not.toEqual(expect.arrayContaining(['P35']));
		}
		const older = gridForEye('OD').map((p) => ({ pointId: p.id }));
		expect(gridForResults('OD', '24-2', older)).toHaveLength(54);
		expect(gridForResults('OD', '24-2', older.filter((p) => p.pointId !== 'P26' && p.pointId !== 'P35'))).toHaveLength(52);
	});

	it('never rescales: remaining points keep their exact coordinates', () => {
		const fit = fitGridToScreen('OS', computeGeometry(fhd(22)));
		const full = gridForEye('OS', DEFAULT_CONFIG.grid, { central: true });
		for (const p of fit.points) expect(full.find((q) => q.id === p.id)).toMatchObject({ x: p.x, y: p.y });
	});

	it('a 16:10 22 inch panel keeps the 21 degree rows', () => {
		const fit = fitGridToScreen('OD', computeGeometry({ diagonalIn: 22, cssWidth: 1680, cssHeight: 1050, dpr: 1 }), 0.43, DEFAULT_CONFIG.grid, false);
		expect(fit.variant).toBe('24-2');
	});

	it('the stimulus radius counts towards fitting', () => {
		// 22" FHD half-height is 137 mm: at 350 mm a 21 deg point with a 0.43 deg spot needs 135.7 mm and fits; a 1 deg spot needs 137.5 mm and does not.
		const g = computeGeometry(fhd(22));
		expect(fitGridToScreen('OD', g, 0.43, DEFAULT_CONFIG.grid, false).variant).toBe('24-2');
		expect(fitGridToScreen('OD', g, 1.0, DEFAULT_CONFIG.grid, false).variant).toBe('24-2-reduced');
	});
});

describe('central supplement (24-2-custom-central)', () => {
	it('adds ten points inside 10 degrees, five per hemifield, with unique ids', () => {
		const all = gridForEye('OD', DEFAULT_CONFIG.grid, { central: true });
		expect(all).toHaveLength(64);
		const sup = all.filter((p) => p.id.startsWith('C'));
		expect(sup).toHaveLength(10);
		expect(sup.every((p) => p.eccentricity <= 10)).toBe(true);
		expect(sup.filter((p) => p.hemifield === 'upper')).toHaveLength(5);
		expect(new Set(all.map((p) => p.id)).size).toBe(64);
		// none coincides with a main-grid point
		const main = gridForEye('OD');
		for (const p of sup) expect(main.some((m) => m.x === p.x && m.y === p.y)).toBe(false);
	});
	it('mirrors for the left eye and is selected by grid variant', () => {
		const od = gridForVariant('OD', '24-2-custom-central').find((p) => p.id === 'C01')!;
		const os = gridForVariant('OS', '24-2-custom-central').find((p) => p.id === 'C01')!;
		expect(od.x).toBe(-7);
		expect(os.x).toBe(7);
		expect(gridForVariant('OD', '24-2')).toHaveLength(54);
		expect(gridForVariant('OD', '24-2-custom-central')).toHaveLength(64);
		expect(gridForVariant('OD', '24-2-custom-central-reduced')).toHaveLength(64);
	});
	it('fits every panel (central points are never omitted) and names the variant', () => {
		const fit = fitGridToScreen('OD', computeGeometry(fhd(21.5)), 0.43, DEFAULT_CONFIG.grid, true);
		expect(fit.variant).toBe('24-2-custom-central-reduced');
		expect(fit.omitted.every((id) => !id.startsWith('C'))).toBe(true);
		expect(fitGridToScreen('OD', computeGeometry(fhd(24)), 0.43, DEFAULT_CONFIG.grid, true).variant).toBe('24-2-custom-central');
		expect(fitGridToScreen('OD', computeGeometry(fhd(24)), 0.43, DEFAULT_CONFIG.grid, false).variant).toBe('24-2');
	});
	it('supplement points connect to neighbours within 6.1 degrees; main-grid adjacency is unchanged', () => {
		const all = gridForEye('OD', DEFAULT_CONFIG.grid, { central: true });
		const c01 = all.find((p) => p.id === 'C01')!; // (-7, 5)
		const n = neighbourIds(c01, all);
		expect(n).toContain(all.find((p) => p.x === -9 && p.y === 3)!.id);
		expect(n).toContain(all.find((p) => p.x === -3 && p.y === 3)!.id);
		expect(n).toContain('C02'); // (-1, 5): 6 deg
		expect(n).toContain('C04'); // (-5, 1)
		expect(n).not.toContain(all.find((p) => p.x === -9 && p.y === -3)!.id); // 8.2 deg, other hemifield
		const main = all.find((p) => p.x === -3 && p.y === 9)!;
		expect(neighbourIds(main, gridForEye('OD'))).toHaveLength(8);
	});
});
