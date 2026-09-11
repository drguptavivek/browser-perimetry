import { describe, expect, it } from 'vitest';
import { computeGeometry, fitsOnScreen } from './geometry';
import { fitGridToScreen } from './grid';
import { planDisplayGeometry } from './setup';

describe('stationary display plan', () => {
	it('preserves every centred drawable location for both eyes and both protocols', () => {
		for (const diagonalIn of [13.3, 22, 23.8, 24, 27]) for (const eye of ['OD', 'OS'] as const) for (const central of [false, true]) {
			const base = computeGeometry({ diagonalIn, cssWidth: 1920, cssHeight: 1080, dpr: 1 });
			const before = fitGridToScreen(eye, base, undefined, undefined, central);
			const after = planDisplayGeometry(eye, base, central);
			for (const p of before.points) expect(after.fit.points.some((q) => q.id === p.id), `${diagonalIn}/${eye}/${p.id}`).toBe(true);
			for (const p of after.fit.points) expect(fitsOnScreen(after.geom, p.x, p.y, 0.43 / 2)).toBe(true);
			expect(after.geom.gazeYawDeg * (eye === 'OD' ? -1 : 1)).toBeGreaterThanOrEqual(0);
		}
	});
	it('does not offer a partial gross check on a small panel', () => {
		const base = computeGeometry({ diagonalIn: 13.3, cssWidth: 1920, cssHeight: 1080, dpr: 1 });
		const plan = planDisplayGeometry('OD', base, false);
		expect(plan.fit.variant).toBe('24-2-reduced');
		expect(plan.grossDrawable).toBe(false);
	});
});
