export const pathVariables = [
  { text: '{USER_ID}', name: 'User ID', example: '1' },
  { text: '{USER_NAME}', name: 'Username', example: 'alex' },
  { text: '{YYYY}', name: 'Year taken', example: '2026' },
  { text: '{MM}', name: 'Month taken', example: '12' },
  { text: '{DD}', name: 'Day taken', example: '06' },
  { text: '{FILENAME}', name: 'Original filename', example: 'IMG_1234' },
  { text: '{ASSET_ID}', name: "Photo's ID on the server", example: '5821' },
]

const maxLength = 200

/** Splits the path so that each variable stands alone. Only a variable has an `example`. */
export function pathParts(path: string): { text: string; example?: string }[] {
  return path.split(/(\{[^{}]*\})/).filter(Boolean)
    .map((text) => pathVariables.find((variable) => variable.text === text) ?? { text })
}

/** Refuses the same paths as the server's `checkSetting`. */
export function pathProblem(path: string): string | undefined {
  const known = pathParts(path).every(({ text, example }) => example !== undefined || /^[A-Za-z0-9 ._/-]+$/.test(text))
  if (!known || path === '' || path.startsWith('/') || path.includes('..')) {
    return "Use only the variables below, letters, numbers, spaces and . _ - /. It can't start with / or contain two dots in a row."
  }
  if (path.length > maxLength) return `The photo path can't be longer than ${maxLength} characters.`
  if (path.split('/').some((name) => /^[ .]*$/.test(name))) {
    return "Every folder and file name in the photo path needs more than periods and spaces, so it can't have // or end with a /."
  }
  if (/^\.incoming[ .]*\//i.test(path)) {
    return "The photo path can't start with the folder .incoming, even with periods or spaces after it, because Pawlaroid uses that folder itself."
  }
}

export function pathWarning(path: string): string | undefined {
  if (path.includes('{USER_ID}') || path.includes('{USER_NAME}')) return undefined
  return "Everyone's photos will share the same folders. Add {USER_ID} or {USER_NAME} to keep each account's apart."
}

/** Where a sample photo would be saved. Like the server, it drops the periods and spaces that end a name. */
export function pathExample(path: string): string {
  const filled = pathParts(path).map(({ text, example }) => example ?? text).join('')
  return `/photos/${filled.replace(/[ .]+(?=\/|$)/g, '')}.HEIC`
}
