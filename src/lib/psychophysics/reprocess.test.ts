import { describe, expect, it } from 'vitest';
import { computeResult, connectedAbsolute } from './classification';
import { DEFAULT_CONFIG, configVersion, type ConfigBundle } from './config';
import { FIELDS } from './fixtures/fields';
import { simulateTest } from './simulation/harness';

/**
 * Reprocessing: the same raw presentation rows recomputed under a modified config version must change
 * only where the modified constants apply.
 */
describe('reprocessing under a modified config', () => {
	const runs = [FIELDS.normal, FIELDS.arcuate, FIELDS.nasal_step].flatMap((f) => [1, 2, 3].map((seed) => simulateTest({ field: f, seed })));

	const reprocess = (cfg: ConfigBundle) =>
		runs.map((r) =>
			computeResult(r.runner.presentations, {
				points: r.runner.opts.points,
				angleOk: true,
				blindSpotStatus: r.result.blindSpotStatus,
				pauses: r.result.reliability.pauses,
				abortReason: r.result.abortReason,
				cfg
			})
		);

	it('is idempotent under the original config', () => {
		const again = reprocess(DEFAULT_CONFIG);
		runs.forEach((r, i) => {
			expect(again[i].points).toEqual(r.result.points);
			expect(again[i].tier).toBe(r.result.tier);
		});
	});

	it('raising the cluster size to 4 changes only tests whose RED depended on a 3-point cluster', () => {
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.protocol.tier.cluster_min_size = 4;
		cfg.protocol.version = '1.1.0-test';
		expect(configVersion(cfg)).not.toBe(configVersion(DEFAULT_CONFIG));
		const again = reprocess(cfg);
		runs.forEach((r, i) => {
			expect(again[i].points).toEqual(r.result.points); // point classification never depends on tier constants
			const hadOnlySmallClusters = r.result.clusters.length > 0 && r.result.clusters.every((c) => c.pointIds.length === 3);
			const otherRedRule = r.result.nonNormalCount >= cfg.protocol.tier.red_non_normal_min || r.result.absoluteCount >= cfg.protocol.tier.red_absolute_min || connectedAbsolute(r.result.points, r.runner.opts.points).length > 0;
			if (r.result.tier === 'RED' && hadOnlySmallClusters && !otherRedRule) expect(again[i].tier).not.toBe('RED');
			else expect(again[i].tier).toBe(r.result.tier);
		});
	});

	it('a stricter false-positive threshold changes reliability only for tests with any false positive', () => {
		const cfg = structuredClone(DEFAULT_CONFIG);
		cfg.protocol.reliability.fp_max_fraction = 0;
		const again = reprocess(cfg);
		runs.forEach((r, i) => {
			if (r.result.reliability.fpCount > 0) expect(again[i].reliability.reliable).toBe(false);
			else expect(again[i].reliability.reliable).toBe(r.result.reliability.reliable);
		});
	});
});
