import { randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { tokenHash } from '../../server/sessions/sessions.ts'

export interface DeviceOptions {
  installId?: string
  name?: string
  lastSeenAt?: number
  archivedAt?: number | null
}

export function addDevice(db: DatabaseSync, userId: number, { installId = randomUUID(), name = 'Alex’s iPhone', lastSeenAt = 0, archivedAt = null }: DeviceOptions = {}): number {
  const { id } = db.prepare(`
    INSERT INTO devices (user_id, install_id, name, model, created_at, last_seen_at, archived_at) VALUES (?, ?, ?, 'iPhone17,1', 0, ?, ?) RETURNING id
  `).get(userId, installId, name, lastSeenAt, archivedAt) as { id: number }
  return id
}

export function addDeviceSession(db: DatabaseSync, userId: number, deviceId: number, now: number): string {
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions (user_id, token_hash, created_at, last_used_at, device_id) VALUES (?, ?, ?, ?, ?)').run(userId, tokenHash(token), now, now, deviceId)
  return token
}
