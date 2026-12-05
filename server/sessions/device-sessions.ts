import type { DatabaseSync } from 'node:sqlite'
import type { DeviceFields } from '../api/device-fields.ts'
import { createSession } from './sessions.ts'

export interface DeviceSession {
  token: string
  device: { id: number; name: string }
}

export function createDeviceSession(db: DatabaseSync, userId: number, { installId, name, model }: DeviceFields, now: number): DeviceSession {
  db.exec('BEGIN')
  try {
    const device = db.prepare(`
      INSERT INTO devices (user_id, install_id, name, model, created_at, last_seen_at)
      VALUES (:userId, :installId, :name, :model, :now, :now)
      ON CONFLICT (user_id, install_id) DO UPDATE SET
        name = excluded.name,
        model = excluded.model,
        last_seen_at = excluded.last_seen_at,
        archived_at = NULL
      RETURNING id, name
    `).get({ userId, installId, name, model, now }) as DeviceSession['device']
    const token = createSession(db, userId, now, device.id)
    db.exec('COMMIT')
    return { token, device }
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}
