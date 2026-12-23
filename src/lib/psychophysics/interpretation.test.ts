import { describe, expect, it } from 'vitest';
import { gridForEye } from './grid';
import { interpretField } from './interpretation';
import { simulateTest } from './simulation/harness';
import { FIELDS, type FieldName } from './fixtures/fields';

function interpret(field: Exclude<FieldName, 'random_noise'>, seed: number, eye: 'OD' | 'OS' = 'OD') {
	const run = simulateTest({ field: FIELDS[field], seed, eye });
	return { run, i: interpretField({ eye, points: run.runner.opts.points, results: run.result.points, clusters: run.result.clusters, presentations: run.runner.presentations, abortReason: run.result.abortReason }) };
}

describe('field interpretation', () => {
	it('normal field', () => {
		const { i } = interpret('normal', 1);
		expect(i.pattern).toBe('normal');
	});
	it('arcuate scotoma reads as arcuate or nasal-step loss in the superior field', () => {
		for (let seed = 1; seed <= 5; seed++) {
			const { run, i } = interpret('arcuate', seed);
			if (run.result.abortReason) continue;
			expect(['arcuate', 'nasal_step']).toContain(i.pattern);
			expect(i.summary).toMatch(/superior/);
		}
	});
	it('two connected absolute points are named, not called isolated', () => {
		const points = gridForEye('OD'), at = (x: number, y: number) => points.find((p) => p.x === x && p.y === y)!.id, lost = [at(-27, -3), at(-21, -3)];
		const results = points.map((p) => ({ pointId: p.id, classification: lost.includes(p.id) ? ('absolute' as const) : ('normal' as const), confidence: 'normal' as const, presentationsCount: 1 }));
		const i = interpretField({ eye: 'OD', points, results, clusters: [], presentations: [], abortReason: null });
		expect(i.pattern).toBe('connected_absolute');
		expect(i.summary).toMatch(/inferior field/);
	});
	it('paracentral defect within 10 degrees', () => {
		const { run, i } = interpret('paracentral_mvz', 3);
		if (!run.result.abortReason) expect(i.pattern).toBe('paracentral');
	});
	it('hemianopia via the gross check names the missed side in field terms for each eye', () => {
		const od = interpret('hemianopia', 7000, 'OD'); // right hemianopia = temporal field of OD
		expect(od.i.summary).toMatch(/temporal half/);
		expect(od.i.pattern).toMatch(/hemianopic/);
		const os = interpret('hemianopia', 7000, 'OS'); // mirrored: temporal field of OS is screen-left
		expect(os.i.summary).toMatch(/temporal half/);
	});
	it('altitudinal and quadrantanopia', () => {
		expect(interpret('altitudinal_superior', 11).i.summary).toMatch(/superior half|superior hemifield/);
		expect(interpret('quadrantanopia_superior', 12).i.pattern).toMatch(/quadrantanopic/);
	});
	it('a persistently high anchor appends the near-maximum-brightness caveat to a completed field', () => {
		const run = simulateTest({ field: FIELDS.normal, seed: 1 });
		const base = { eye: 'OD' as const, points: run.runner.opts.points, results: run.result.points, clusters: run.result.clusters, presentations: run.runner.presentations, abortReason: run.result.abortReason };
		expect(interpretField({ ...base, anchorStatus: 'ok' }).summary).not.toMatch(/moderate loss is not excluded/);
		const high = interpretField({ ...base, anchorStatus: 'high' });
		expect(high.pattern).toBe('normal');
		expect(high.summary).toMatch(/anchor high on repeat/);
		expect(high.summary).toMatch(/moderate loss is not excluded/);
	});
	it('non-responder is not interpretable', () => {
		const run = simulateTest({ field: FIELDS.normal, seed: 5, persona: 'non_responder' });
		const i = interpretField({ eye: 'OD', points: run.runner.opts.points, results: run.result.points, clusters: run.result.clusters, presentations: run.runner.presentations, abortReason: run.result.abortReason });
		expect(i.pattern).toBe('not_interpretable');
		expect(i.summary).toMatch(/no usable pattern/);
	});
});
