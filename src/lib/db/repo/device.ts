/** Drizzle implementation of DeviceRepo. Upsert keeps the row's identity but refreshes profile + lastSeen. */
import { asc, eq } from 'drizzle-orm';
import type { DeviceRecord } from '../../domain';
import type { DeviceRepo } from '../repositories';
import type { Db } from '../client';
import { schema } from '../client';

export function createDeviceRepo(db: Db): DeviceRepo {
	return {
		async upsert(d: DeviceRecord): Promise<void> {
			db.transaction((tx) => {
				const existing = tx.select({ id: schema.device.id }).from(schema.device).where(eq(schema.device.id, d.id)).get();
				if (existing) {
					tx.update(schema.device)
						.set({
							siteId: d.siteId,
							label: d.label,
							diagonalIn: d.diagonalIn,
							cssWidth: d.cssWidth,
							cssHeight: d.cssHeight,
							dpr: d.dpr,
							platform: d.platform,
							userAgent: d.userAgent,
							measuredRefreshHz: d.measuredRefreshHz,
							lastSeen: d.lastSeen
						})
						.where(eq(schema.device.id, d.id))
						.run();
				} else {
					tx.insert(schema.device).values(d).run();
				}
			});
		},

		async byId(id: string): Promise<DeviceRecord | null> {
			const row = db.select().from(schema.device).where(eq(schema.device.id, id)).get();
			return row ?? null;
		},

		async list(siteId?: string): Promise<DeviceRecord[]> {
			const q = db.select().from(schema.device).orderBy(asc(schema.device.createdAt), asc(schema.device.id));
			return (siteId ? q.where(eq(schema.device.siteId, siteId)) : q).all();
		}
	};
}
