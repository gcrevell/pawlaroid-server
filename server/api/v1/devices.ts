import { signedIn, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { deviceResponse, type DeviceResponse, type DeviceRow } from './device-response.ts'

export function listDevices(request: ApiRequest, { db }: AppContext): ApiResponse & { body: { devices: DeviceResponse[] } } {
  const { user, deviceId } = signedIn(request)
  const rows = db.prepare(`
    SELECT id, name, model, created_at, last_seen_at, archived_at FROM devices WHERE user_id = ? ORDER BY last_seen_at DESC, id DESC
  `).all(user.id) as unknown as DeviceRow[]
  return { body: { devices: rows.map((row) => deviceResponse(row, deviceId)) } }
}
