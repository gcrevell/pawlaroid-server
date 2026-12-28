import type { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import { signedInDevice, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { assetColumns, assetResponses, type AssetRow } from './asset-response.ts'

const pageSize = 500

export function listAssets(request: ApiRequest, { db }: AppContext): ApiResponse {
  const { user } = signedInDevice(request)
  return { headers: { 'Content-Type': 'application/json; charset=utf-8' }, stream: assetsJson(db, user.id) }
}

async function* assetsJson(db: DatabaseSync, userId: number): AsyncGenerator<string> {
  const nextPage = db.prepare(`SELECT ${assetColumns} FROM assets WHERE user_id = ? AND id > ? ORDER BY id LIMIT ${pageSize}`)
  let lastId = 0
  let separator = ''
  yield '{"assets":['
  while (true) {
    const rows = nextPage.all(userId, lastId) as unknown as AssetRow[]
    const last = rows.at(-1)
    if (last === undefined) break
    yield separator + assetResponses(db, rows).map((asset) => JSON.stringify(asset)).join(',')
    lastId = last.id
    separator = ','
    // Reading a page blocks, so let other requests in before the next one.
    await setImmediate()
  }
  yield ']}\n'
}
