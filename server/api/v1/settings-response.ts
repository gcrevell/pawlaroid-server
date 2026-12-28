import type { DatabaseSync } from 'node:sqlite'
import { settingDefinitions, settingSections } from '../../settings/setting-definitions.ts'
import type { SettingDefinition, SettingKey } from '../../settings/setting-definitions.ts'
import { settingValue, type SettingValue } from '../../settings/stored-settings.ts'

type Sent<Definition> = Definition extends unknown ? Omit<Definition, 'scope' | 'default'> : never

export type SettingResponse = Sent<SettingDefinition> & { key: SettingKey, value: SettingValue }

export type SectionResponse = Omit<(typeof settingSections)[number], 'settings'> & { settings: SettingResponse[] }

export interface SettingsResponse {
  settings: { id: string, name: string, icon: string, sections: SectionResponse[] }[]
}

export function settingsResponse(db: DatabaseSync, userId: number): SettingsResponse {
  const settingOf = (key: SettingKey): SettingResponse => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { scope, default: _default, ...sent }: SettingDefinition = settingDefinitions[key]
    return { key, ...sent, value: settingValue(db, userId, key) }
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
