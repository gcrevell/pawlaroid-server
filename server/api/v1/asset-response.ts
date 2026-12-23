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

export const storedFileColumns = `type, lower(hex(sha256)) AS sha256`

export function assetResponse(row: AssetRow, files: AssetFileRow[]): AssetResponse {
  return {
    cloudId: row.cloud_id,
    localId: row.local_id,
    id: row.id,
    modifiedAt: row.modified_at === null ? null : new Date(row.modified_at).toISOString(),
    files,
  }
}
