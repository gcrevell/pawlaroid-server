import type { SettingOfType } from '../api/types.ts'
import { SettingsRow } from '../components/settings-section.tsx'

const gibibyte = 1024 ** 3

export function NumberSetting({ setting }: { setting: SettingOfType<'number'> }) {
  return <SettingsRow name={setting.name}>{withUnit(Number(setting.value), setting.unit)}</SettingsRow>
}

function withUnit(value: number, unit = ''): string {
  if (unit === 'bytes') return `${shown(value / gibibyte)} GiB`
  return `${shown(value)} ${value === 1 ? unit.replace(/s$/, '') : unit}`.trim()
}

function shown(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
