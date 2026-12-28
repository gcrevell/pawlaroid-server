import type { SettingResponse, SettingValue } from '../api/types.ts'
import { BooleanSetting } from './boolean-setting.tsx'
import { DropdownSetting } from './dropdown-setting.tsx'
import { NumberSetting } from './number-setting.tsx'
import { PhotoPathSetting } from './photo-path-setting.tsx'
import type { SaveStatus } from './use-settings.ts'

interface SettingProps {
  setting: SettingResponse
  disabledReason?: string
  status?: SaveStatus
  save: (value: SettingValue) => void
}

export function Setting({ setting, disabledReason, status, save }: SettingProps) {
  switch (setting.type) {
    case 'boolean': return <BooleanSetting setting={setting} disabledReason={disabledReason} status={status} save={save} />
    case 'number': return <NumberSetting setting={setting} disabledReason={disabledReason} status={status} save={save} />
    case 'dropdown': return <DropdownSetting setting={setting} disabledReason={disabledReason} status={status} save={save} />
    case 'photoPath': return <PhotoPathSetting setting={setting} disabledReason={disabledReason} status={status} save={save} />
    default: return null
  }
}
