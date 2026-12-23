import { signedIn, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { settingsResponse, type SettingsResponse } from './settings-response.ts'

export function listSettings(request: ApiRequest, { db }: AppContext): ApiResponse & { body: SettingsResponse } {
  return { body: settingsResponse(db, signedIn(request).user.id) }
}
