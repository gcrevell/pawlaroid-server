import type { SettingOfType } from '../api/types.ts'
import { shownNumber } from './number-rules.ts'
import { SettingRow } from './setting-row.tsx'

export function NumberSetting({ setting, disabledReason }: { setting: SettingOfType<'number'>, disabledReason?: string }) {
  return <SettingRow setting={setting} disabledReason={disabledReason}>{shownNumber(setting)}</SettingRow>
}
