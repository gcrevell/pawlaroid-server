import type { DatabaseSync } from 'node:sqlite'

export interface AssetRow {
  id: number
  cloud_id: string | null
  local_id: string
  modified_at: number | null
}

export interface AssetFileRow {
  type: string
  sha256: string
}

export interface AssetResponse {
  cloudId: string | null
  localId: string
  id: number
  modifiedAt: string | null
  files: AssetFileRow[]
}

export const assetColumns = 'id, cloud_id, local_id, modified_at'

export function assetResponses(db: DatabaseSync, rows: AssetRow[]): AssetResponse[] {
  const files = db.prepare(`
    SELECT asset_id, type, lower(hex(sha256)) AS sha256 FROM asset_files
    WHERE asset_id IN (SELECT value FROM json_each(?)) AND stored_at IS NOT NULL AND removed_at IS NULL ORDER BY id
  `).all(JSON.stringify(rows.map(({ id }) => id))) as unknown as (AssetFileRow & { asset_id: number })[]
  const filesByAsset = Map.groupBy(files, ({ asset_id }) => asset_id)
  return rows.map((row) => assetResponse(row, (filesByAsset.get(row.id) ?? []).map(({ type, sha256 }) => ({ type, sha256 }))))
}

function assetResponse(row: AssetRow, files: AssetFileRow[]): AssetResponse {
  return {
    cloudId: row.cloud_id,
    localId: row.local_id,
    id: row.id,
    modifiedAt: row.modified_at === null ? null : new Date(row.modified_at).toISOString(),
    files,
  }
}
