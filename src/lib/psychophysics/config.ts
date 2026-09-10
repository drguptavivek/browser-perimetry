import protocol from '../config/protocol.json';
import hillOfVision from '../config/hill_of_vision.json';
import grid from '../config/grid_24-2.json';

export type ProtocolConfig = typeof protocol;
export type HillOfVisionConfig = typeof hillOfVision;
export type GridConfig = typeof grid;

/** Every constant that affects a level or a classification, bundled and versioned. */
export interface ConfigBundle {
	protocol: ProtocolConfig;
	hillOfVision: HillOfVisionConfig;
	grid: GridConfig;
}

export const DEFAULT_CONFIG: ConfigBundle = { protocol, hillOfVision, grid };

/** Identifies exactly which constants a test used, e.g. "protocol@1.0.0+hov@1.0.0+grid@1.0.0". */
export function configVersion(c: ConfigBundle = DEFAULT_CONFIG): string {
	return `protocol@${c.protocol.version}+hov@${c.hillOfVision.version}+grid@${c.grid.version}`;
}

export const VIEWING_DISTANCE_MM = protocol.viewing_distance_mm;
export const BACKGROUND_FRACTION = protocol.background_fraction;
export const C_MAX_DEVICE = protocol.c_max_device;
