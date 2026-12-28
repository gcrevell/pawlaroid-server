import type { SettingOfType } from '../api/types.ts'
import { ColoredPath } from './path-field.tsx'
import { SettingRow } from './setting-row.tsx'

export function PhotoPathSetting({ setting, disabledReason }: { setting: SettingOfType<'photoPath'>, disabledReason?: string }) {
  const segments = String(setting.value).split(/(?<=\/)/)
  return (
    <SettingRow setting={setting} disabledReason={disabledReason}>
      <code>{segments.map((segment) => <span class="path-segment"><ColoredPath path={segment} /></span>)}</code>
    </SettingRow>
  )
}
