import { Switch } from '@satellite-nebula/preact'
import type { SettingOfType, SettingValue } from '../api/types.ts'
import { SettingRow } from './setting-row.tsx'
import type { SaveStatus } from './use-settings.ts'

interface BooleanSettingProps {
  setting: SettingOfType<'boolean'>
  status?: SaveStatus
  save: (value: SettingValue) => void
}

export function BooleanSetting({ setting, status, save }: BooleanSettingProps) {
  return (
    <SettingRow setting={setting} description={setting.description} status={status}>
      <Switch
        aria-labelledby={`${setting.key}-name`}
        aria-describedby={setting.description && `${setting.key}-description`}
        checked={setting.value === true}
        onChange={(event) => save(event.currentTarget.checked)}
      />
    </SettingRow>
  )
}
