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

	// A patient whose (site, UHID) already exists under another id is the same person: the server row wins
	// and every test in this push that referenced the device's id is re-pointed at it.
	const patientIdMap = new Map<string, string>();
	for (const patient of payload.patients) {
		const { conflict, serverId } = await repos.patients.upsert(patient);
		if (conflict && serverId && serverId !== patient.id) patientIdMap.set(patient.id, serverId);
		accepted.push({ entity: 'patient', entityId: patient.id, conflict });
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'patient', entityId: patient.id, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict });
	}

	for (const check of payload.sessionChecks) {
		let conflict = false;
		try {
			await repos.sessionChecks.upsert(check);
		} catch (err) {
			console.error(`sync: session check ${check.id} rejected:`, err instanceof Error ? err.message : err);
			conflict = true;
		}
		accepted.push({ entity: 'session_check', entityId: check.id, conflict });
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'session_check', entityId: check.id, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict });
	}

	for (const raw of payload.tests) {
		const mapped = patientIdMap.get(raw.test.patientId);
		const bundle = mapped ? { ...raw, test: { ...raw.test, patientId: mapped } } : raw;
		let conflict = false;
		try {
			await repos.tests.insertBundle(bundle);
		} catch (err) {
			// A bundle the database refuses (for example a foreign key to a record this server never received)
			// must not fail the whole push: it is reported as a conflict and the rest of the push proceeds.
			console.error(`sync: test ${bundle.test.id} rejected:`, err instanceof Error ? err.message : err);
			conflict = true;
		}
		accepted.push({ entity: 'test', entityId: bundle.test.id, conflict });
		logRows.push({ id: ulid(), deviceId: payload.deviceId, entity: 'test', entityId: bundle.test.id, pushedAt: payload.clientTimeUtc, serverReceivedAt: nowIso, conflict });
	}

	await repos.syncLog.append(logRows);

	const clientTimeMs = Date.parse(payload.clientTimeUtc);
	const clockOffsetMs = Number.isFinite(clientTimeMs) ? now.getTime() - clientTimeMs : 0;

	const revokedUserIds = siteId
		? (await repos.users.list(siteId)).filter((u) => !u.active).map((u) => u.id)
		: await repos.users.revokedSince(null);

	return { serverTimeUtc: nowIso, clockOffsetMs, accepted, revokedUserIds, configVersion: configVersion() };
}
