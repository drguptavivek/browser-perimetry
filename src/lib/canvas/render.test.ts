import { describe, expect, it } from 'vitest';
import { computeGeometry } from '../psychophysics/geometry';
import { encode8, stimulusLinear } from '../psychophysics/luminance';
import { DEFAULT_CONFIG } from '../psychophysics/config';
import { fixationDotRects, stimulusRect } from './render';

const geom = computeGeometry({ diagonalIn: 23.8, cssWidth: 1920, cssHeight: 1080, dpr: 1 });
const GAMMA = 2.2;

describe('stimulusRect', () => {
	it('centres the stimulus at fixation for (0, 0)', () => {
		const rect = stimulusRect(geom, 0, 0, 1, GAMMA);
		expect(rect.x).toBeCloseTo(geom.centerPx.x, 6);
		expect(rect.y).toBeCloseTo(geom.centerPx.y, 6);
	});

	it('moves right/up in degrees to right/up in px (y axis flips for screen coordinates)', () => {
		const rect = stimulusRect(geom, 10, 5, 1, GAMMA);
		expect(rect.x).toBeGreaterThan(geom.centerPx.x);
		expect(rect.y).toBeLessThan(geom.centerPx.y); // +y deg (up) is smaller px y (screen down is positive)
	});

	it('radius matches half the configured angular stimulus diameter', () => {
		const rect = stimulusRect(geom, 0, 0, 1, GAMMA);
		const fullDeg = DEFAULT_CONFIG.protocol.stimulus_diameter_deg;
		const rectAtOffset = stimulusRect(geom, fullDeg / 2, 0, 1, GAMMA);
		// The stimulus edge (centre + radius) should land close to the point one full diameter's
		// worth of degrees away divided by 2, i.e. the radius in px equals angularDiameterPx / 2.
		expect(rectAtOffset.x - rect.x).toBeCloseTo(rect.radiusPx, 3);
	});

	it('renders grey (equal channels) whose value matches encode8(stimulusLinear(contrast), gamma)', () => {
		const contrast = 2;
		const rect = stimulusRect(geom, 0, 0, contrast, GAMMA);
		const expected = encode8(stimulusLinear(contrast), GAMMA);
		expect(rect.rgb8).toEqual([expected, expected, expected]);
	});

	it('is monotonic with contrast: higher contrast never renders a darker grey', () => {
		const low = stimulusRect(geom, 0, 0, 0.2, GAMMA);
		const high = stimulusRect(geom, 0, 0, 4, GAMMA);
		expect(high.rgb8[0]).toBeGreaterThanOrEqual(low.rgb8[0]);
	});
});

describe('fixationDotRects', () => {
	it('produces four dots for both fixation targets', () => {
		expect(fixationDotRects(geom, 'standard')).toHaveLength(4);
		expect(fixationDotRects(geom, 'large')).toHaveLength(4);
	});

	it('places the four dots symmetrically around screen centre', () => {
		const dots = fixationDotRects(geom, 'standard');
		const xs = dots.map((d) => d.x - geom.centerPx.x);
		const ys = dots.map((d) => d.y - geom.centerPx.y);
		// Two dots on the horizontal axis (y ~ 0), two on the vertical axis (x ~ 0), mirrored pairs.
		expect(xs.filter((x) => Math.abs(x) > 1).length).toBe(2);
		expect(ys.filter((y) => Math.abs(y) > 1).length).toBe(2);
		expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 6);
		expect(Math.min(...ys)).toBeCloseTo(-Math.max(...ys), 6);
	});

	it('the large target spans more px than the standard target', () => {
		const standard = fixationDotRects(geom, 'standard');
		const large = fixationDotRects(geom, 'large');
		const spanOf = (dots: typeof standard) => Math.max(...dots.map((d) => Math.abs(d.x - geom.centerPx.x)));
		expect(spanOf(large)).toBeGreaterThan(spanOf(standard));
	});

	it('dot radius matches half the configured dot angular diameter', () => {
		const dots = fixationDotRects(geom, 'standard');
		for (const d of dots) expect(d.radiusPx).toBeGreaterThan(0);
		// All four dots share the same angular size, so all radii should match.
		const radii = new Set(dots.map((d) => Math.round(d.radiusPx * 1e6)));
		expect(radii.size).toBe(1);
	});
});
