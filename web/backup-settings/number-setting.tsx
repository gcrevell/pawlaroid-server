import type { SettingOfType } from '../api/types.ts'
import { SettingRow } from './setting-row.tsx'

const gibibyte = 1024 ** 3

export function NumberSetting({ setting, disabledReason }: { setting: SettingOfType<'number'>, disabledReason?: string }) {
  return <SettingRow setting={setting} disabledReason={disabledReason}>{withUnit(Number(setting.value), setting.unit)}</SettingRow>
}

function withUnit(value: number, unit = ''): string {
  if (unit === 'bytes') return `${shown(value / gibibyte)} GiB`
  return `${shown(value)} ${value === 1 ? unit.replace(/s$/, '') : unit}`.trim()
}

function shown(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
