/** Select one stationary gaze for the entire eye without sacrificing the centred drawable grid. */
import { DEFAULT_CONFIG, type ConfigBundle } from './config';
import { fitsOnScreen, withOptimalFixation, type ScreenGeometry } from './geometry';
import { expectedBlindSpot, eyeX, fitGridToScreen } from './grid';
import type { Eye } from './types';

export function planDisplayGeometry(eye: Eye, centred: ScreenGeometry, central: boolean, cfg: ConfigBundle = DEFAULT_CONFIG) {
	const setup = cfg.protocol.setup;
	const size = cfg.protocol.stimulus_diameter_deg;
	// The safety inset travels with the geometry so the presenter's live fit check applies it as well.
	const base: ScreenGeometry = { ...centred, safetyMarginPx: Math.max(0, setup.inner_margin_mm ?? 0) * centred.pxPerMm };
	const baseline = fitGridToScreen(eye, base, size, cfg.grid, central);
	const gross = cfg.protocol.gross_field.points_od_frame.map(([x, y]) => ({ x: eyeX(eye, x), y, sizeDeg: cfg.protocol.gross_field.stimulus_diameter_deg }));
	const grossFits = gross.every((p) => fitsOnScreen(base, p.x, p.y, p.sizeDeg / 2));
	const bs = expectedBlindSpot(eye, cfg.grid);
	const bsOffset = Math.max(cfg.protocol.blind_spot.search_offset_deg, cfg.protocol.blind_spot.extended_offset_deg);
	const probes = [{ x: bs.x, y: bs.y }, { x: bs.x - bsOffset, y: bs.y }, { x: bs.x + bsOffset, y: bs.y }, { x: bs.x, y: bs.y - bsOffset }, { x: bs.x, y: bs.y + bsOffset }];
	const fixationSpan = cfg.protocol.fixation_target.large_deg / 2;
	const required = [
		...baseline.points.map((p) => ({ x: p.x, y: p.y, sizeDeg: size })),
		...probes.filter((p) => fitsOnScreen(base, p.x, p.y, size / 2)).map((p) => ({ ...p, sizeDeg: size })),
		...(grossFits ? gross : []),
		...[[fixationSpan, 0], [-fixationSpan, 0], [0, fixationSpan], [0, -fixationSpan]].map(([x, y]) => ({ x, y, sizeDeg: cfg.protocol.fixation_target.dot_deg }))
	];
	const geom = withOptimalFixation(base, eye, required, size, setup.max_gaze_yaw_deg ?? 80);
	const fit = fitGridToScreen(eye, geom, size, cfg.grid, central);
	return { geom, fit, grossDrawable: gross.every((p) => fitsOnScreen(geom, p.x, p.y, p.sizeDeg / 2)) };
}
