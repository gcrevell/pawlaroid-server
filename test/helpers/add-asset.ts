import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

export interface AssetOptions {
  deviceId?: number | null
  cloudId?: string | null
  localId?: string
  originalFilename?: string
  mediaType?: 'image' | 'video' | 'audio'
  pathBase?: string | null
}

export function addAsset(db: DatabaseSync, userId: number, { deviceId = null, cloudId = null, localId = randomUUID(), originalFilename = 'IMG_0001.HEIC', mediaType = 'image', pathBase = null }: AssetOptions = {}): number {
  const { id } = db.prepare(`
    INSERT INTO assets (user_id, device_id, cloud_id, local_id, original_filename, media_type, path_base, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0) RETURNING id
  `).get(userId, deviceId, cloudId, localId, originalFilename, mediaType, pathBase) as { id: number }
  return id
}

export interface AssetFileOptions {
  type?: string
  originalFilename?: string
  uti?: string
  size?: number
  sha256?: Buffer
  path?: string | null
  storedAt?: number | null
  removedAt?: number | null
}

export function addAssetFile(db: DatabaseSync, assetId: number, { type = 'photo', originalFilename = 'IMG_0001.HEIC', uti = 'public.heic', size = 1, sha256 = Buffer.alloc(32, 1), path = null, storedAt = null, removedAt = null }: AssetFileOptions = {}): number {
  const { id } = db.prepare(`
    INSERT INTO asset_files (asset_id, type, original_filename, uti, size, sha256, path, declared_at, stored_at, removed_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING id
  `).get(assetId, type, originalFilename, uti, size, sha256, path, storedAt, removedAt) as { id: number }
  return id
}
