import type { SettingDefinition } from './setting-definitions.ts'

export const photoPathVariables = ['{USER_ID}', '{USER_NAME}', '{YYYY}', '{MM}', '{DD}', '{FILENAME}', '{ASSET_ID}']

const maxPathLength = 255
const maxNameLength = 100
const variablePattern = /\{[^{}]*\}/g
const allowedText = /^[A-Za-z0-9 ._/-]*$/

export function checkSetting(definition: SettingDefinition, value: unknown): string | undefined {
  switch (definition.type) {
    case 'boolean':
      return typeof value === 'boolean' ? undefined : 'The value must be true or false.'
    case 'number':
      return checkNumber(definition.min, definition.max, value)
    case 'dropdown': {
      const values = definition.options.map((option) => option.value)
      return values.includes(value as string) ? undefined : `The value must be one of ${values.join(', ')}.`
    }
    case 'photoPath':
      return checkPhotoPath(value)
  }
}

function checkNumber(min: number | undefined, max: number | undefined, value: unknown): string | undefined {
  const range =
    min !== undefined && max !== undefined ? ` from ${min} to ${max}` : min !== undefined ? ` of at least ${min}` : max !== undefined ? ` of at most ${max}` : ''
  if (!Number.isSafeInteger(value) || (min !== undefined && (value as number) < min) || (max !== undefined && (value as number) > max)) {
    return `The value must be a whole number${range}.`
  }
}

function checkPhotoPath(path: unknown): string | undefined {
  if (typeof path !== 'string' || path === '') return `The photo path can't be empty.`
  if (path.length > maxPathLength) return `The photo path can't be longer than ${maxPathLength} characters.`
  if (path.startsWith('/')) return `The photo path can't start with /.`
  if (path.includes('..')) return `The photo path can't contain two periods in a row.`

  const unknown = path.match(variablePattern)?.find((variable) => !photoPathVariables.includes(variable))
  if (unknown) return `${unknown} isn't a photo path variable. The variables are ${photoPathVariables.join(', ')}.`
  const text = path.replace(variablePattern, '')
  if (text.includes('{') || text.includes('}')) return `Every { in the photo path needs a matching }.`
  if (!allowedText.test(text)) return `The photo path can use only the letters A to Z, numbers, spaces and . _ - / around its variables.`

  const names = path.split('/')
  for (const [index, name] of names.entries()) {
    if (name === '') return `The photo path can't have an empty folder name, such as // or a / at the end.`
    if (name.length > maxNameLength) return `A folder or file name in the photo path can't be longer than ${maxNameLength} characters.`
    if (!name.includes('{') && /^[ .]*$/.test(name)) return `A folder or file name in the photo path can't be only periods and spaces.`
    if (index < names.length - 1 && /[ .]$/.test(name)) return `A folder name in the photo path can't end with a period or a space.`
  }
}
