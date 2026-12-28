import type { SettingOfType } from '../api/types.ts'
import { SettingsRow } from '../components/settings-section.tsx'

export function BooleanSetting({ setting }: { setting: SettingOfType<'boolean'> }) {
  return <SettingsRow name={setting.name} description={setting.description}>{setting.value === true ? 'On' : 'Off'}</SettingsRow>
}
