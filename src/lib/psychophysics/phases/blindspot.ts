import type { ConfigBundle } from '../config';
import { expectedBlindSpot } from '../grid';
import type { Rng } from '../rng';
import type { BlindSpotStatus, Eye } from '../types';

interface Probe {
	x: number;
	y: number;
	seen: boolean | null;
}

/**
 * Blind-spot mapping (protocol 4.5): C_max probes at the expected location and 4 neighbours (+-2 deg).
 * Unseen probes define the blind spot; if all are seen, extend once by +-3 deg, then give up ('not_found').
 */
export class BlindSpotPhase {
	private probes: Probe[] = [];
	private current: Probe | null = null;
	private stage: 1 | 2 = 1;
	readonly expected: { x: number; y: number };
	done = false;
	status: BlindSpotStatus = 'not_found';
	centre: { x: number; y: number };

	constructor(
		eye: Eye,
		private cfg: ConfigBundle,
		private rng: Rng
	) {
		this.expected = expectedBlindSpot(eye, cfg.grid);
		this.centre = { ...this.expected };
		this.probes = this.makeProbes(cfg.protocol.blind_spot.search_offset_deg, true);
	}

	private makeProbes(off: number, includeCentre: boolean): Probe[] {
		const { x, y } = this.expected;
		const list: Probe[] = [
			{ x: x + off, y, seen: null },
			{ x: x - off, y, seen: null },
			{ x, y: y + off, seen: null },
			{ x, y: y - off, seen: null }
		];
		if (includeCentre) list.push({ x, y, seen: null });
		return this.rng.shuffle(list);
	}

	get contrast(): number {
		return this.cfg.protocol.c_max_device;
	}

	nextProbe(): { x: number; y: number } | null {
		if (this.done) return null;
		this.current = this.probes.find((p) => p.seen === null) ?? null;
		return this.current ? { x: this.current.x, y: this.current.y } : null;
	}

	record(seen: boolean): void {
		if (!this.current) return;
		this.current.seen = seen;
		this.current = null;
		if (this.probes.some((p) => p.seen === null)) return;
		const unseen = this.probes.filter((p) => p.seen === false);
		if (unseen.length > 0) {
			this.centre = {
				x: unseen.reduce((s, p) => s + p.x, 0) / unseen.length,
				y: unseen.reduce((s, p) => s + p.y, 0) / unseen.length
			};
			this.status = 'mapped';
			this.done = true;
		} else if (this.stage === 1) {
			this.stage = 2;
			this.probes = this.makeProbes(this.cfg.protocol.blind_spot.extended_offset_deg, false);
		} else {
			this.status = 'not_found';
			this.centre = { ...this.expected };
			this.done = true;
		}
	}
}
