import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { PerimetryDb } from './schema';

it('upgrades an existing version-one queue without losing its records', async () => {
	const name = 'perimetry-upgrade-test';
	await Dexie.delete(name);
	const old = new Dexie(name);
	old.version(1).stores({ syncQueue: '++id, entity, entityId, enqueuedAt' });
	await old.table('syncQueue').add({ entity: 'patient', entityId: 'old-patient', enqueuedAt: '2026-01-01', attempts: 2, lastError: 'network' });
	await old.table('syncQueue').add({ entity: 'patient', entityId: 'old-patient', enqueuedAt: '2026-01-02', attempts: 3, lastError: 'latest network error' });
	old.close();
	const upgraded = new PerimetryDb(name);
	try {
		const row = await upgraded.syncQueue.where('[entity+entityId]').equals(['patient', 'old-patient']).first();
		expect(row).toMatchObject({ entityId: 'old-patient', attempts: 3, lastError: 'latest network error', revision: 1, status: 'pending', nextAttemptAt: null });
		expect(await upgraded.syncQueue.count()).toBe(1);
	} finally {
		upgraded.close();
		await Dexie.delete(name);
	}
});
