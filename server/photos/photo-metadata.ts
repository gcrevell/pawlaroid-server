import { posix } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'

interface FileMetadata {
  name: string
  type: AssetFields['files'][number]['type']
  originalFilename: string
  size: number
  sha256: string
  storedAt: string
}

// A detail with no value is undefined, so it's left out of what's written. Its key is still there, so that merging removes an old value.
export interface PhotoMetadata {
  originalFilename: string
  takenAt?: string
  location?: { latitude: number, longitude: number }
  mediaType: AssetFields['mediaType']
  mediaSubtypes: number
  width?: number
  height?: number
  durationMs?: number
  favorite: boolean
  hidden: boolean
  burstId?: string
  burstSelection?: number
  representsBurst?: boolean
  cloudId?: string
  localId: string
  modifiedAt?: string
  device?: string
  files: FileMetadata[]
}

interface AssetRow extends Omit<PhotoMetadata, 'takenAt' | 'location' | 'favorite' | 'hidden' | 'representsBurst' | 'modifiedAt' | 'files'> {
  takenAt?: number
  takenOffsetMinutes?: number
  latitude?: number
  longitude?: number
  favorite: number
  hidden: number
  representsBurst: number
  modifiedAt?: number
}

// Lists all of the photo's stored files, or only the one given.
export function photoMetadata(db: DatabaseSync, assetId: number, fileId: number | null = null): PhotoMetadata {
  const row = db.prepare(`
    SELECT original_filename AS originalFilename, taken_at AS takenAt, taken_offset_minutes AS takenOffsetMinutes, latitude, longitude,
      media_type AS mediaType, media_subtypes AS mediaSubtypes, width, height, duration_ms AS durationMs, favorite, hidden,
      burst_id AS burstId, burst_selection AS burstSelection, represents_burst AS representsBurst,
      cloud_id AS cloudId, local_id AS localId, modified_at AS modifiedAt, devices.name AS device
    FROM assets LEFT JOIN devices ON devices.id = assets.device_id
    WHERE assets.id = ?
  `).get(assetId) as object
  const asset = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)) as unknown as AssetRow
  const { takenAt, takenOffsetMinutes = 0, latitude, longitude, burstId, modifiedAt } = asset
  return {
    originalFilename: asset.originalFilename,
    takenAt: takenAt === undefined ? undefined : isoTime(takenAt, takenOffsetMinutes),
    location: latitude === undefined || longitude === undefined ? undefined : { latitude, longitude },
    mediaType: asset.mediaType,
    mediaSubtypes: asset.mediaSubtypes,
    width: asset.width,
    height: asset.height,
    durationMs: asset.durationMs,
    favorite: asset.favorite === 1,
    hidden: asset.hidden === 1,
    burstId,
    burstSelection: burstId === undefined ? undefined : asset.burstSelection,
    representsBurst: burstId === undefined ? undefined : asset.representsBurst === 1,
    cloudId: asset.cloudId,
    localId: asset.localId,
    modifiedAt: modifiedAt === undefined ? undefined : new Date(modifiedAt).toISOString(),
    device: asset.device,
    files: storedFiles(db, assetId, fileId),
  }
}

function storedFiles(db: DatabaseSync, assetId: number, fileId: number | null): FileMetadata[] {
  const rows = db.prepare(`
    SELECT path, type, original_filename AS originalFilename, size, lower(hex(sha256)) AS sha256, stored_at AS storedAt
    FROM asset_files WHERE asset_id = :assetId AND stored_at IS NOT NULL AND removed_at IS NULL AND (:fileId IS NULL OR id = :fileId) ORDER BY id
  `).all({ assetId, fileId }) as unknown as (Omit<FileMetadata, 'name' | 'storedAt'> & { path: string, storedAt: number })[]
  return rows.map(({ path, storedAt, ...file }) => ({ name: posix.basename(path), ...file, storedAt: new Date(storedAt).toISOString() }))
}

function isoTime(at: number, offsetMinutes: number): string {
  const local = new Date(at + offsetMinutes * 60_000).toISOString().replace(/(\.000)?Z$/, '')
  const minutes = Math.abs(offsetMinutes)
  const offset = [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':')
  return `${local}${offsetMinutes < 0 ? '-' : '+'}${offset}`
}
