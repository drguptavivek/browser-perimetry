/**
 * Core of `POST /api/sync`, factored out of the route so it can be unit tested against
 * `createMemoryDb()` without going through SvelteKit. The caller (the route handler) is
 * responsible for validating the raw request body against `isSyncPushRequest` first — this
 * function trusts the shape of `payload` but still treats every id inside it as a claim to be
 * resolved through the repository layer, never as permission.
 */
import { ulid } from 'ulid';
import type { DeviceRecord, SyncLogRow, SyncPushRequest, SyncPushResponse } from '../domain';
import type { AppRepos } from '../db';
import { configVersion } from '../psychophysics/config';

/**
 * Ensures `deviceId` has a row and its `lastSeen` is current. The sync payload carries only a
 * device id (no profile), so a device seen for the first time is auto-registered with placeholder
 * profile fields, attributed to the site of whichever technician appears in this push — the
 * technician always exists because the device performs its mandatory session check before any
 * test can run. Returns the device's siteId, or null if it could not be resolved (an essentially
 * empty push from a device the server has never heard of).
 */
async function touchDevice(repos: AppRepos, payload: SyncPushRequest, now: string): Promise<string | null> {
	const existing = await repos.devices.byId(payload.deviceId);
	if (existing) {
		await repos.devices.upsert({ ...existing, lastSeen: now });
		return existing.siteId;
	}

	const technicianId = payload.sessionChecks[0]?.technicianId ?? payload.tests[0]?.test.technicianId ?? null;
	if (!technicianId) return null;
	const technician = await repos.users.byId(technicianId);
	if (!technician) return null;

	const device: DeviceRecord = {
		id: payload.deviceId,
		siteId: technician.siteId,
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

export async function handleSyncPush(repos: AppRepos, payload: SyncPushRequest, now: Date): Promise<SyncPushResponse> {
	const nowIso = now.toISOString();
	const logRows: SyncLogRow[] = [];
	const accepted: SyncPushResponse['accepted'] = [];

	const siteId = await touchDevice(repos, payload, nowIso);
	logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'device', entityId: payload.deviceId, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict: false });

	for (const patient of payload.patients) {
		const { conflict } = await repos.patients.upsert(patient);
		accepted.push({ entity: 'patient', entityId: patient.id, conflict });
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'patient', entityId: patient.id, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict });
	}

	for (const check of payload.sessionChecks) {
		await repos.sessionChecks.upsert(check);
		accepted.push({ entity: 'session_check', entityId: check.id, conflict: false });
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'session_check', entityId: check.id, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict: false });
	}

	for (const bundle of payload.tests) {
		await repos.tests.insertBundle(bundle);
		accepted.push({ entity: 'test', entityId: bundle.test.id, conflict: false });
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'test', entityId: bundle.test.id, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict: false });
	}

	await repos.syncLog.append(logRows);

	const clientTimeMs = Date.parse(payload.clientTimeUtc);
	const clockOffsetMs = Number.isFinite(clientTimeMs) ? now.getTime() - clientTimeMs : 0;

	const revokedUserIds = siteId
		? (await repos.users.list(siteId)).filter((u) => !u.active).map((u) => u.id)
		: await repos.users.revokedSince(null);

	return { serverTimeUtc: nowIso, clockOffsetMs, accepted, revokedUserIds, configVersion: configVersion() };
}
