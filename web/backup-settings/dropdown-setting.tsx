import { Alert, Select } from '@satellite-nebula/preact'
import type { SettingOfType, SettingValue } from '../api/types.ts'
import { SettingRow } from './setting-row.tsx'
import type { SaveStatus } from './use-settings.ts'

interface DropdownSettingProps {
  setting: SettingOfType<'dropdown'>
  disabledReason?: string
  status?: SaveStatus
  save: (value: SettingValue) => void
}

export function DropdownSetting({ setting, disabledReason, status, save }: DropdownSettingProps) {
  const warning = setting.options.find((option) => option.value === setting.value)?.warning
  const options = setting.options.map(({ value, name, description }) => ({ value, label: name, description: description || undefined }))
  return (
    <SettingRow
      setting={setting}
      disabledReason={disabledReason}
      status={status}
      below={<div role="status">{warning && <Alert variant="warning" message={warning} />}</div>}
    >
      <Select
        aria-labelledby={`${setting.key}-name`}
        disabled={disabledReason !== undefined}
        options={options}
        value={String(setting.value)}
        onChange={save}
      />
    </SettingRow>
  )
}
