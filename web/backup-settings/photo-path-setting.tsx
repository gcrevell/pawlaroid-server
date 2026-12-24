import type { SettingOfType } from '../api/types.ts'
import { SettingRow } from './setting-row.tsx'

export function PhotoPathSetting({ setting, disabledReason }: { setting: SettingOfType<'photoPath'>, disabledReason?: string }) {
  return <SettingRow setting={setting} disabledReason={disabledReason}><code>{String(setting.value).split(/(?<=\/)/).map(pathSegment)}</code></SettingRow>
}

function pathSegment(segment: string) {
  const parts = segment.split(/(\{\w+\})/)
  return <span class="path-segment">{parts.map((part) => part.startsWith('{') ? <span class="path-variable">{part}</span> : part)}</span>
}
