import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PatientRecord } from '../domain';
import { offlineDb } from './schema';
import { getPatient, savePatient, searchPatients } from './store';
import { currentUser, getCachedUser } from './auth';

const user = { userId: 'user-1', username: 'tech', role: 'technician' as const, siteId: 'site-1' };
const patient = (id: string, siteId = 'site-1'): PatientRecord => ({ id, siteId, uhid: `UH-${id}`, name: `Patient ${id}`, age: 40, sex: 'female', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });

async function reset(): Promise<void> {
	const db = offlineDb();
	await db.transaction('rw', db.tables, async () => { for (const table of db.tables) await table.clear(); });
	await db.kv.put({ key: 'authSession', value: { user, expiresAt: new Date(Date.now() + 60_000).toISOString() } });
}

afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); await reset(); });

describe('offline patient writes and search', () => {
	it('aligns the cached sync identity with a changed server session', async () => {
		await reset();
		const changed = { ...user, userId: 'user-2', siteId: 'site-2' };
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ user: changed }))));
		await currentUser();
		await expect(getCachedUser()).resolves.toEqual(changed);
	});
	it('caches a selected remote patient without enqueueing a server overwrite', async () => {
		await reset();
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify([patient('remote')]))));
		await expect(getPatient('remote')).resolves.toEqual(patient('remote'));
		expect(await offlineDb().patients.get('remote')).toEqual(patient('remote'));
		expect(await offlineDb().syncQueue.count()).toBe(0);
	});

	it('deduplicates a local patient remapped to a canonical server ID', async () => {
		await savePatient(patient('local'));
		await offlineDb().kv.put({ key: 'patientAlias:local', value: 'canonical' });
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify([patient('canonical')]))));
		await expect(searchPatients('patient')).resolves.toEqual([patient('local')]);
	});

	it('rolls back the patient when enqueue fails', async () => {
		const db = offlineDb();
		vi.spyOn(db.syncQueue, 'add').mockRejectedValueOnce(new Error('quota'));
		await expect(savePatient(patient('rollback'))).rejects.toThrow('quota');
		expect(await db.patients.get('rollback')).toBeUndefined();
	});

	it('advances the queue revision for concurrent saves of one patient', async () => {
		await Promise.all([savePatient(patient('same')), savePatient({ ...patient('same'), name: 'Latest' })]);
		expect(await offlineDb().patients.get('same')).toMatchObject({ name: 'Latest' });
		expect((await offlineDb().syncQueue.toArray())[0]).toMatchObject({ entityId: 'same', revision: 2, status: 'pending' });
	});

	it('merges site-scoped remote results and keeps local rows authoritative', async () => {
		await savePatient(patient('local'));
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify([patient('remote'), patient('other', 'site-2'), { ...patient('local'), name: 'Server copy' }]), { status: 200, headers: { 'content-type': 'application/json' } })));
		await expect(searchPatients('patient')).resolves.toEqual(expect.arrayContaining([patient('local'), patient('remote')]));
		const result = await searchPatients('patient');
		expect(result.find((p) => p.id === 'other')).toBeUndefined();
		expect(result.find((p) => p.id === 'local')?.name).toBe('Patient local');
	});

	it('does not fall back to local data after an authorization error', async () => {
		await savePatient(patient('unauthorized'));
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
		await expect(searchPatients('unauthorized')).rejects.toThrow('401');
	});
});
