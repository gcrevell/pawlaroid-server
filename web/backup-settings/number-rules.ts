import type { SettingOfType } from '../api/types.ts'

type NumberSetting = SettingOfType<'number'>

const gibibyte = 1024 ** 3

export function shownNumber(setting: NumberSetting): string {
  return withUnit(Number(setting.value) / unitOf(setting).size, setting)
}

/** The exact value, in the unit it's typed in. */
export function typedNumber(setting: NumberSetting): string {
  return String(Number(setting.value) / unitOf(setting).size)
}

export function unitOf({ unit = '' }: NumberSetting): { name: string; size: number } {
  return unit === 'bytes' ? { name: 'GiB', size: gibibyte } : { name: unit, size: 1 }
}

export function rangeOf(setting: NumberSetting): string | undefined {
  const { size } = unitOf(setting)
  const min = setting.min === undefined ? undefined : Math.ceil(setting.min / size)
  const max = setting.max === undefined ? undefined : Math.floor(setting.max / size)
  if (min !== undefined && max !== undefined) return `${shown(min)} to ${withUnit(max, setting)}`
  if (min !== undefined) return `${withUnit(min, setting)} or more`
  if (max !== undefined) return `${withUnit(max, setting)} or less`
}

export function checkNumber(setting: NumberSetting, text: string): { value: number } | { problem: string } {
  const typed = text.trim()
  if (!/^-?\d+([.,]\d+)?$/.test(typed)) return { problem: 'Enter a number.' }
  if (/[.,]/.test(typed)) return { problem: 'Enter a whole number.' }

  const value = Number(typed) * unitOf(setting).size
  const { min = -Infinity, max = Infinity } = setting
  if (value < min || value > max) return { problem: `Enter ${rangeOf(setting)}.` }
  if (!Number.isSafeInteger(value)) return { problem: 'Enter a smaller number.' }
  return { value }
}

function withUnit(value: number, setting: NumberSetting): string {
  const { name } = unitOf(setting)
  return `${shown(value)} ${value === 1 ? name.replace(/s$/, '') : name}`.trim()
}

function shown(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
