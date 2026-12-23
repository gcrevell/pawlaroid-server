import { signedInDevice, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { HttpError } from '../http-error.ts'
import { assetColumns, assetResponse, storedFileColumns, type AssetFileRow, type AssetResponse, type AssetRow } from './asset-response.ts'

const maxIds = 500

export async function lookupAssets(request: ApiRequest, { db }: AppContext): Promise<ApiResponse & { body: { assets: AssetResponse[] } }> {
  const { user, deviceId } = signedInDevice(request)
  const { cloudIds, localIds } = idsIn(await request.json())
  const rows = db.prepare(`
    SELECT ${assetColumns} FROM assets WHERE user_id = ? AND cloud_id IN (SELECT value FROM json_each(?))
    UNION
    SELECT ${assetColumns} FROM assets WHERE device_id = ? AND cloud_id IS NULL AND local_id IN (SELECT value FROM json_each(?))
    ORDER BY id
  `).all(user.id, JSON.stringify(cloudIds), deviceId, JSON.stringify(localIds)) as unknown as AssetRow[]
  const files = db.prepare(`
    SELECT asset_id, ${storedFileColumns} FROM asset_files
    WHERE asset_id IN (SELECT value FROM json_each(?)) AND stored_at IS NOT NULL AND removed_at IS NULL ORDER BY id
  `).all(JSON.stringify(rows.map(({ id }) => id))) as unknown as (AssetFileRow & { asset_id: number })[]
  return {
    body: {
      assets: rows.map((row) => assetResponse(row, files.filter(({ asset_id }) => asset_id === row.id).map(({ type, sha256 }) => ({ type, sha256 })))),
    },
  }
}

function idsIn({ cloudIds, localIds }: Record<string, unknown>): { cloudIds: string[], localIds: string[] } {
  if (!isTextList(cloudIds) || !isTextList(localIds)) throw new HttpError(400, 'Send cloudIds and localIds, each as a list of strings.')
  if (cloudIds.length + localIds.length > maxIds) throw new HttpError(400, `Look up at most ${maxIds} IDs at a time.`, {}, 'too_many_ids')
  return { cloudIds, localIds }
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}
