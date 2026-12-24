import type { SettingOfType } from '../api/types.ts'
import { SettingsRow } from '../components/settings-section.tsx'

export function DropdownSetting({ setting }: { setting: SettingOfType<'dropdown'> }) {
  return <SettingsRow name={setting.name}>{setting.options.find((option) => option.value === setting.value)?.name}</SettingsRow>
}
