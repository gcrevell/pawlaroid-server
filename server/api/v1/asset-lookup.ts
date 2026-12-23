import { signedInDevice, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { HttpError } from '../http-error.ts'
import { assetColumns, assetResponses, type AssetResponse, type AssetRow } from './asset-response.ts'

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
  return { body: { assets: assetResponses(db, rows) } }
}

function idsIn({ cloudIds, localIds }: Record<string, unknown>): { cloudIds: string[], localIds: string[] } {
  if (!isTextList(cloudIds) || !isTextList(localIds)) throw new HttpError(400, 'Send cloudIds and localIds, each as a list of strings.')
  if (cloudIds.length + localIds.length > maxIds) throw new HttpError(400, `Look up at most ${maxIds} IDs at a time.`, {}, 'too_many_ids')
  return { cloudIds, localIds }
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}
