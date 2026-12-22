/**
 * Core of `POST /api/sync`, factored out of the route so it can be unit tested against
 * `createMemoryDb()` without going through SvelteKit. The caller (the route handler) is
 * responsible for validating the raw request body against `isSyncPushRequest` first — this
 * function trusts the shape of `payload` but still treats every id inside it as a claim to be
 * resolved through the repository layer, never as permission.
 */
import { ulid } from 'ulid';
import type { DeviceRecord, SyncEntityOutcome, SyncLogRow, SyncPushRequest, SyncPushResponse } from '../domain';
import type { AppRepos } from '../db';
import { isPermanentWriteError, RepositoryConflictError } from '../db/errors';
import { configVersion } from '../psychophysics/config';

/**
 * Ensures `deviceId` has a row and its `lastSeen` is current. The sync payload carries only a
 * device id (no profile), so a device seen for the first time is auto-registered with placeholder
 * profile fields, attributed to the site of whichever technician appears in this push — the
 * technician always exists because the device performs its mandatory session check before any
 * test can run. Returns the device's siteId, or null if it could not be resolved (an essentially
 * empty push from a device the server has never heard of).
 */
async function touchDevice(repos: AppRepos, payload: SyncPushRequest, now: string, authenticatedSiteId?: string): Promise<string | null> {
	const existing = await repos.devices.byId(payload.deviceId);
	if (existing) {
		if (authenticatedSiteId && existing.siteId !== authenticatedSiteId) throw new RepositoryConflictError('Device site mismatch');
		await repos.devices.upsert({ ...existing, lastSeen: now });
		return existing.siteId;
	}

	const technicianId = payload.sessionChecks[0]?.technicianId ?? payload.tests[0]?.test.technicianId ?? null;
	const technician = technicianId ? await repos.users.byId(technicianId) : null;
	const siteId = authenticatedSiteId ?? technician?.siteId;
	if (!siteId) return null;

	const device: DeviceRecord = {
		id: payload.deviceId,
		siteId,
		label: 'Auto-registered device',
		diagonalIn: 0,
		cssWidth: 0,
		cssHeight: 0,
		dpr: 1,
		platform: 'unknown',
		userAgent: 'unknown',
		measuredRefreshHz: null,
		createdAt: now,
		lastSeen: now
	};
	await repos.devices.upsert(device);
	return device.siteId;
}

export async function handleSyncPush(repos: AppRepos, payload: SyncPushRequest, now: Date, authenticatedSiteId?: string): Promise<SyncPushResponse> {
	const nowIso = now.toISOString();
	const logRows: SyncLogRow[] = [];
	const accepted: SyncPushResponse['accepted'] = [];

	const siteId = await touchDevice(repos, payload, nowIso, authenticatedSiteId);
	if (!siteId) throw new Error('Cannot determine device site');
	logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'device', entityId: payload.deviceId, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict: false });
	accepted.push({ entity: 'device', entityId: payload.deviceId, conflict: false, status: 'accepted' });

	async function writeEntity(entity: SyncEntityOutcome['entity'], entityId: string, write: () => Promise<Partial<SyncEntityOutcome> | void>): Promise<SyncEntityOutcome> {
		let outcome: SyncEntityOutcome;
		try {
			outcome = { entity, entityId, conflict: false, status: 'accepted', ...await write() };
		} catch (error) {
			const permanent = isPermanentWriteError(error);
			outcome = { entity, entityId, conflict: true, status: permanent ? 'conflict' : 'retry',
				message: permanent ? 'Record could not be accepted. Review its linked records before retrying.' : 'Server could not save this record. A retry is scheduled.' };
		}
		accepted.push(outcome);
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity, entityId, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict: outcome.conflict });
		return outcome;
	}

	// A patient whose (site, UHID) already exists under another id is the same person: the server row wins
	// and every test in this push that referenced the device's id is re-pointed at it.
	const patientIdMap = new Map<string, string>();
	const patientOutcomes = new Map<string, SyncEntityOutcome>();
	for (const patient of payload.patients) {
		const outcome = await writeEntity('patient', patient.id, async () => {
			const existing = await repos.patients.byId(patient.id);
			if (patient.siteId !== siteId || (existing && (existing.siteId !== siteId || existing.uhid !== patient.uhid))) throw new RepositoryConflictError('Patient identity mismatch');
			const { conflict, serverId } = await repos.patients.upsert(patient);
			if (serverId !== patient.id) patientIdMap.set(patient.id, serverId);
			return { conflict, serverId };
		});
		patientOutcomes.set(patient.id, outcome);
	}

	const checkOutcomes = new Map<string, SyncEntityOutcome>();
	for (const check of payload.sessionChecks) {
		const outcome = await writeEntity('session_check', check.id, async () => {
			const existing = await repos.sessionChecks.byId(check.id);
			if (existing && (existing.technicianId !== check.technicianId || existing.deviceId !== check.deviceId)) throw new RepositoryConflictError('Session identity mismatch');
			await repos.sessionChecks.upsert(check);
		});
		checkOutcomes.set(check.id, outcome);
	}

	const testOutcomes = new Map<string, SyncEntityOutcome>();
	for (const raw of [...payload.tests].sort((a, b) => Number(!!a.test.repeatOfTestId) - Number(!!b.test.repeatOfTestId))) {
		const mapped = patientIdMap.get(raw.test.patientId);
		const bundle = mapped ? { ...raw, test: { ...raw.test, patientId: mapped } } : raw;
		const outcome = await writeEntity('test', bundle.test.id, async () => {
			const dependencies = [patientOutcomes.get(raw.test.patientId), checkOutcomes.get(raw.test.sessionCheckId), testOutcomes.get(raw.test.repeatOfTestId ?? '')];
			const failed = dependencies.find((result) => result && result.status !== 'accepted');
			if (failed) return { status: failed.status, conflict: true, message: 'A linked record must sync before this test can be saved.' };
			const existing = await repos.tests.byId(bundle.test.id);
			if (existing && (existing.patientId !== bundle.test.patientId || existing.technicianId !== bundle.test.technicianId || existing.deviceId !== payload.deviceId)) throw new RepositoryConflictError('Test identity mismatch');
			const patient = await repos.patients.byId(bundle.test.patientId);
			const check = await repos.sessionChecks.byId(bundle.test.sessionCheckId);
			if (!patient || patient.siteId !== siteId || !check || check.deviceId !== payload.deviceId || check.technicianId !== bundle.test.technicianId) throw new RepositoryConflictError('Invalid linked record');
			await repos.tests.insertBundle(bundle);
		});
		testOutcomes.set(bundle.test.id, outcome);
	}

	await repos.syncLog.append(logRows);

	const clientTimeMs = Date.parse(payload.clientTimeUtc);
	const clockOffsetMs = Number.isFinite(clientTimeMs) ? now.getTime() - clientTimeMs : 0;

	const revokedUserIds = siteId
		? (await repos.users.list(siteId)).filter((u) => !u.active).map((u) => u.id)
		: await repos.users.revokedSince(null);

	return { serverTimeUtc: nowIso, clockOffsetMs, accepted, revokedUserIds, configVersion: configVersion() };
}
