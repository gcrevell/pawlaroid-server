import { catchUpMetadata } from '../../photos/catch-up-metadata.ts'
import { checkSetting } from '../../settings/check-setting.ts'
import { settingDefinitions, type SettingDefinition, type SettingKey } from '../../settings/setting-definitions.ts'
import { storeSettings, type SettingValue } from '../../settings/stored-settings.ts'
import { signedIn, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { HttpError } from '../http-error.ts'
import { settingsResponse, type SettingsResponse } from './settings-response.ts'

interface Change {
  key: SettingKey
  definition: SettingDefinition
  value: unknown
}

export function listSettings(request: ApiRequest, { db }: AppContext): ApiResponse & { body: SettingsResponse } {
  return { body: settingsResponse(db, signedIn(request).user.id) }
}

export async function saveSettings(request: ApiRequest, { db, photosDir, now }: AppContext): Promise<ApiResponse & { body: SettingsResponse }> {
  const { user } = signedIn(request)
  const changes = changesIn(await request.json())
  const adminOnly = user.is_admin === 1 ? undefined : changes.find(({ definition }) => definition.scope === 'server')
  if (adminOnly) throw new HttpError(403, `Only an admin can change ${adminOnly.definition.name}.`, {}, 'admin_required')
  for (const { definition, value } of changes) {
    const problem = checkSetting(definition, value)
    if (problem) throw new HttpError(400, `Nothing was saved. Check ${definition.name}. ${problem}`, {}, 'invalid_setting')
  }
  storeSettings(db, user.id, changes.map(({ key, value }) => ({ key, value: value as SettingValue })), now())
  if (changes.some(({ key }) => key === 'metadataFormat' || key === 'metadataScope')) void catchUpMetadata(db, photosDir)
  return { body: settingsResponse(db, user.id) }
}

function changesIn({ settings }: Record<string, unknown>): Change[] {
  const entries = Array.isArray(settings) ? settings as unknown[] : []
  const keys = entries.map((entry) => (typeof entry === 'object' && entry !== null ? (entry as { key?: unknown }).key : undefined))
  if (entries.length === 0 || keys.some((key) => typeof key !== 'string') || new Set(keys).size < keys.length) {
    throw new HttpError(400, 'Send settings as a list of objects like { "key": "fullSyncDays", "value": 14 }, with each setting once.')
  }
  return entries.map((entry, index) => {
    const key = keys[index] as string
    if (!Object.hasOwn(settingDefinitions, key)) {
      throw new HttpError(400, `Nothing was saved. Pawlaroid has no setting called "${key}". The settings are: ${Object.keys(settingDefinitions).join(', ')}.`, {}, 'invalid_setting')
    }
    return { key: key as SettingKey, definition: settingDefinitions[key as SettingKey], value: (entry as { value?: unknown }).value }
  })
}
