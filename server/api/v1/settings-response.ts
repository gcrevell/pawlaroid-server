import type { DatabaseSync } from 'node:sqlite'
import { settingDefinitions, settingSections } from '../../settings/setting-definitions.ts'
import type { SettingDefinition, SettingKey } from '../../settings/setting-definitions.ts'
import { accountSetting, serverSetting } from '../../settings/stored-settings.ts'

export interface SettingsResponse {
  settings: { id: string, name: string, icon: string, sections: object[] }[]
}

export function settingsResponse(db: DatabaseSync, userId: number): SettingsResponse {
  const settingOf = (key: SettingKey): object => {
    const definition: SettingDefinition = settingDefinitions[key]
    const sent: Record<string, unknown> = { ...definition }
    delete sent.scope
    delete sent.default
    const value = definition.scope === 'server' ? serverSetting(db, key as 'photoPath') : accountSetting(db, userId, key as 'edits')
    return { key, ...sent, value }
  }
  return {
    settings: [{
      id: 'backup',
      name: 'Backup settings',
      icon: 'upload',
      sections: settingSections.map(({ settings, ...section }) => ({ ...section, settings: settings.map(settingOf) })),
    }],
  }
}
