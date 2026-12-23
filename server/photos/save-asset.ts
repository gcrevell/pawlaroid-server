import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'

export interface SavedAsset {
  id: number
  isNew: boolean
  // How this description's modifiedAt compares with the asset's. Both are false when either time is null.
  isNewer: boolean
  isOlder: boolean
}

interface KnownAsset {
  id: number
  modifiedAt: number | null
}

export function saveAsset(db: DatabaseSync, userId: number, deviceId: number, fields: AssetFields, now: number): SavedAsset {
  const known = findAsset(db, userId, deviceId, fields)
  if (known === undefined) return { id: insertAsset(db, userId, deviceId, fields, now), isNew: true, isNewer: false, isOlder: false }
  const { id } = known
  const change = fields.modifiedAt === null || known.modifiedAt === null ? 0 : fields.modifiedAt - known.modifiedAt
  if (change < 0) db.prepare('UPDATE assets SET cloud_id = ? WHERE id = ? AND cloud_id IS NULL').run(fields.cloudId, id)
  else updateAsset(db, id, fields, now)
  return { id, isNew: false, isNewer: change > 0, isOlder: change < 0 }
}

function findAsset(db: DatabaseSync, userId: number, deviceId: number, { cloudId, localId }: AssetFields): KnownAsset | undefined {
  const columns = 'id, modified_at AS modifiedAt'
  const byCloudId = db.prepare(`SELECT ${columns} FROM assets WHERE user_id = ? AND cloud_id = ?`).get(userId, cloudId)
  const row = byCloudId ?? db.prepare(`SELECT ${columns} FROM assets WHERE user_id = ? AND device_id = ? AND local_id = ? AND cloud_id IS NULL`).get(userId, deviceId, localId)
  return row as KnownAsset | undefined
}

function insertAsset(db: DatabaseSync, userId: number, deviceId: number, fields: AssetFields, now: number): number {
  const { id } = db.prepare(`
    INSERT INTO assets (
      user_id, device_id, cloud_id, local_id, original_filename, media_type, media_subtypes,
      burst_id, burst_selection, represents_burst, taken_at, taken_offset_minutes, modified_at,
      latitude, longitude, width, height, duration_ms, favorite, hidden, created_at, updated_at
    ) VALUES (
      :userId, :deviceId, :cloudId, :localId, :originalFilename, :mediaType, :mediaSubtypes,
      :burstId, :burstSelection, :representsBurst, :takenAt, :takenOffsetMinutes, :modifiedAt,
      :latitude, :longitude, :width, :height, :durationMs, :favorite, :hidden, :now, :now
    ) RETURNING id
  `).get({ ...detailsOf(fields), userId, deviceId, localId: fields.localId, now }) as { id: number }
  return id
}

function updateAsset(db: DatabaseSync, id: number, fields: AssetFields, now: number): void {
  db.prepare(`
    UPDATE assets SET
      cloud_id = :cloudId,
      original_filename = :originalFilename,
      media_type = :mediaType,
      media_subtypes = :mediaSubtypes,
      burst_id = :burstId,
      burst_selection = :burstSelection,
      represents_burst = :representsBurst,
      taken_at = :takenAt,
      taken_offset_minutes = :takenOffsetMinutes,
      modified_at = coalesce(:modifiedAt, modified_at),
      latitude = :latitude,
      longitude = :longitude,
      width = :width,
      height = :height,
      duration_ms = :durationMs,
      favorite = :favorite,
      hidden = :hidden,
      updated_at = :now
    WHERE id = :id
  `).run({ ...detailsOf(fields), id, now })
}

function detailsOf(fields: AssetFields) {
  return {
    cloudId: fields.cloudId,
    originalFilename: fields.originalFilename,
    mediaType: fields.mediaType,
    mediaSubtypes: fields.mediaSubtypes,
    burstId: fields.burstId,
    burstSelection: fields.burstSelection,
    representsBurst: Number(fields.representsBurst),
    takenAt: fields.takenAt,
    takenOffsetMinutes: fields.takenOffsetMinutes,
    modifiedAt: fields.modifiedAt,
    latitude: fields.location?.latitude ?? null,
    longitude: fields.location?.longitude ?? null,
    width: fields.width,
    height: fields.height,
    durationMs: fields.durationMs,
    favorite: Number(fields.favorite),
    hidden: Number(fields.hidden),
  }
}
