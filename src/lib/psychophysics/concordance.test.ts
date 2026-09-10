import { describe, expect, it } from 'vitest';
import { concordance, sectorsForPoint, type DiscSector } from './concordance';
import sectorMap from '../config/sector_map.json';
import grid from '../config/grid_24-2.json';
import type { PointClassification, PointResult } from './types';

const ALL_SECTORS = Object.keys(sectorMap.sectors) as DiscSector[];

function result(pointId: string, classification: PointClassification): PointResult {
	return { pointId, classification, confidence: 'normal', presentationsCount: 1 };
}

describe('sector_map.json coverage', () => {
	it('every one of the 54 grid points appears in exactly one sector', () => {
		const seen = new Map<string, string>();
		for (const [sector, ids] of Object.entries(sectorMap.sectors)) {
			for (const id of ids) {
				expect(seen.has(id)).toBe(false); // no id assigned twice
				seen.set(id, sector);
			}
		}
		expect(seen.size).toBe(54);
		for (const p of grid.points) {
			expect(seen.has(p.id)).toBe(true);
			expect(sectorsForPoint(p.id)).toEqual([seen.get(p.id)]);
		}
	});

	it('has exactly the six Garway-Heath sectors', () => {
		expect(ALL_SECTORS.sort()).toEqual(['inferonasal', 'inferotemporal', 'nasal', 'superonasal', 'superotemporal', 'temporal'].sort());
	});

	it('an unknown point id maps to no sector', () => {
		expect(sectorsForPoint('P99')).toEqual([]);
	});
});

describe('concordance', () => {
	it('is priority when tier is RED and a defective point falls in a reported sector', () => {
		const [pointId] = sectorMap.sectors.superotemporal;
		const points = [result(pointId, 'absolute')];
		const c = concordance(points, ['superotemporal'], 'RED');
		expect(c.priority).toBe(true);
		expect(c.concordantSectors).toEqual(['superotemporal']);
	});

	it('is priority when tier is AMBER under the same conditions', () => {
		const [pointId] = sectorMap.sectors.nasal;
		const c = concordance([result(pointId, 'relative')], ['nasal'], 'AMBER');
		expect(c.priority).toBe(true);
	});

	it('is not priority when tier is GREEN or RETEST, even with a concordant sector', () => {
		const [pointId] = sectorMap.sectors.temporal;
		const points = [result(pointId, 'absolute')];
		expect(concordance(points, ['temporal'], 'GREEN').priority).toBe(false);
		expect(concordance(points, ['temporal'], 'RETEST').priority).toBe(false);
	});

	it('is not priority when the defect is outside every reported sector', () => {
		const [pointId] = sectorMap.sectors.superonasal;
		const c = concordance([result(pointId, 'absolute')], ['inferotemporal'], 'RED');
		expect(c.priority).toBe(false);
		expect(c.concordantSectors).toEqual([]);
	});

	it('is not priority when no sectors were reported', () => {
		const [pointId] = sectorMap.sectors.inferonasal;
		expect(concordance([result(pointId, 'absolute')], [], 'RED').priority).toBe(false);
	});

	it('normal and untested points never contribute, regardless of sector', () => {
		const [pointId] = sectorMap.sectors.inferotemporal;
		const c = concordance([result(pointId, 'normal'), result('P01', 'untested')], ['inferotemporal', 'inferonasal'], 'RED');
		expect(c.priority).toBe(false);
	});

	it('deduplicates and sorts concordant sectors across multiple defective points', () => {
		const points = [
			result(sectorMap.sectors.nasal[0], 'absolute'),
			result(sectorMap.sectors.nasal[1], 'relative'), // same sector, should not duplicate
			result(sectorMap.sectors.temporal[0], 'relative')
		];
		const c = concordance(points, ['temporal', 'nasal', 'superonasal'], 'RED');
		expect(c.concordantSectors).toEqual(['nasal', 'temporal']); // sorted, deduped; superonasal absent (no defect there)
		expect(c.priority).toBe(true);
	});

	it('ignores an unrecognised reported-sector name rather than throwing', () => {
		const [pointId] = sectorMap.sectors.superotemporal;
		expect(() => concordance([result(pointId, 'absolute')], ['not_a_sector'], 'RED')).not.toThrow();
		expect(concordance([result(pointId, 'absolute')], ['not_a_sector'], 'RED').priority).toBe(false);
	});
});
