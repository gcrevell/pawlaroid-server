import type { SettingResponse } from '../api/types.ts'
import { BooleanSetting } from './boolean-setting.tsx'
import { DropdownSetting } from './dropdown-setting.tsx'
import { NumberSetting } from './number-setting.tsx'
import { PhotoPathSetting } from './photo-path-setting.tsx'

export function Setting({ setting }: { setting: SettingResponse }) {
  switch (setting.type) {
    case 'boolean': return <BooleanSetting setting={setting} />
    case 'number': return <NumberSetting setting={setting} />
    case 'dropdown': return <DropdownSetting setting={setting} />
    case 'photoPath': return <PhotoPathSetting setting={setting} />
    default: return null
  }
}
