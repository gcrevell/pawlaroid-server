import type { DatabaseSync } from 'node:sqlite'

export interface AssetRow {
  id: number
  cloud_id: string | null
  local_id: string
  modified_at: number | null
}

interface AssetFileRow {
  asset_id: number
  type: string
  sha256: string
  is_newest: 0 | 1
}

interface AssetFileResponse {
  type: string
  sha256: string
  isNewest: boolean
}

export interface AssetResponse {
  cloudId: string | null
  localId: string
  id: number
  modifiedAt: string | null
  files: AssetFileResponse[]
}

export const assetColumns = 'id, cloud_id, local_id, modified_at'

export function assetResponses(db: DatabaseSync, rows: AssetRow[]): AssetResponse[] {
  const files = db.prepare(`
    SELECT asset_id, type, lower(hex(sha256)) AS sha256,
      declared_at = (SELECT max(declared_at) FROM asset_files AS described WHERE described.asset_id = asset_files.asset_id) AS is_newest
    FROM asset_files
    WHERE asset_id IN (SELECT value FROM json_each(?)) AND stored_at IS NOT NULL AND removed_at IS NULL ORDER BY id
  `).all(JSON.stringify(rows.map(({ id }) => id))) as unknown as AssetFileRow[]
  const filesByAsset = Map.groupBy(files, ({ asset_id }) => asset_id)
  return rows.map((row) => assetResponse(row, filesByAsset.get(row.id) ?? []))
}

function assetResponse(row: AssetRow, files: AssetFileRow[]): AssetResponse {
  return {
    cloudId: row.cloud_id,
    localId: row.local_id,
    id: row.id,
    modifiedAt: row.modified_at === null ? null : new Date(row.modified_at).toISOString(),
    files: files.map(({ type, sha256, is_newest }) => ({ type, sha256, isNewest: is_newest === 1 })),
  }
}
