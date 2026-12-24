import type { SettingOfType } from '../api/types.ts'
import { SettingsRow } from '../components/settings-section.tsx'

export function PhotoPathSetting({ setting }: { setting: SettingOfType<'photoPath'> }) {
  return <SettingsRow name={setting.name}><code>{String(setting.value).split(/(?<=\/)/).map(pathSegment)}</code></SettingsRow>
}

function pathSegment(segment: string) {
  const parts = segment.split(/(\{\w+\})/)
  return <span class="path-segment">{parts.map((part) => part.startsWith('{') ? <span class="path-variable">{part}</span> : part)}</span>
}
