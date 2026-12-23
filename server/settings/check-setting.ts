import { incomingName, isInIncoming } from '../photos/photos-dir.ts'
import type { SettingDefinition } from './setting-definitions.ts'

export const photoPathVariables = ['{USER_ID}', '{USER_NAME}', '{YYYY}', '{MM}', '{DD}', '{FILENAME}', '{ASSET_ID}']

const maxPathLength = 200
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
  const outOfRange = (min !== undefined && (value as number) < min) || (max !== undefined && (value as number) > max)
  if (Number.isSafeInteger(value) && !outOfRange) return
  if (Number.isInteger(value) && !outOfRange) {
    return `The value must be a whole number from ${min ?? Number.MIN_SAFE_INTEGER} to ${max ?? Number.MAX_SAFE_INTEGER}.`
  }
  return `The value must be a whole number${range}.`
}

function checkPhotoPath(path: unknown): string | undefined {
  if (typeof path !== 'string') return 'The photo path has to be text.'
  if (path === '') return `The photo path can't be empty.`
  if (path.length > maxPathLength) return `The photo path can't be longer than ${maxPathLength} characters.`
  if (path.startsWith('/')) return `The photo path can't start with /.`
  if (path.includes('..')) return `The photo path can't contain two periods in a row.`

  const unknown = path.match(variablePattern)?.find((variable) => !photoPathVariables.includes(variable))
  if (unknown) return `${unknown} isn't a photo path variable. The variables are ${photoPathVariables.join(', ')}.`
  const text = path.replace(variablePattern, '')
  if (text.includes('{') || text.includes('}')) return `The photo path has a { or } that isn't part of a variable such as {USER_ID}.`
  if (!allowedText.test(text)) return `The photo path can use only the letters A to Z, numbers, spaces and . _ - / around its variables.`

  const names = path.split('/')
  if (names.some((name) => name.replace(/[ .]/g, '') === '')) {
    return `Every folder and file name in the photo path needs more than periods and spaces, so it can't have // or end with a /.`
  }
  if (isInIncoming(path)) {
    return `The photo path can't start with the folder ${incomingName}, even with periods or spaces after it, because Pawlaroid uses that folder itself.`
  }
}
