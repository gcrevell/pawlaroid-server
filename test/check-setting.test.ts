import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { checkSetting } from '../server/settings/check-setting.ts'
import { settingDefinitions } from '../server/settings/setting-definitions.ts'

const toggle = { scope: 'account', type: 'boolean', name: 'Toggle', default: true } as const
const days = { scope: 'account', type: 'number', name: 'Days', default: 7, min: 1, max: 90 } as const
const atLeastOne = { scope: 'server', type: 'number', name: 'At least one', default: 1, min: 1 } as const
const photoPath = settingDefinitions.photoPath

function checkAll(definition: Parameters<typeof checkSetting>[0], allowed: unknown[], refused: unknown[]): void {
  for (const value of allowed) assert.equal(checkSetting(definition, value), undefined, `${String(value)} should be allowed`)
  for (const value of refused) assert.equal(typeof checkSetting(definition, value), 'string', `${String(value)} should be refused`)
}

test('a boolean must be true or false', () => {
  checkAll(toggle, [true, false], ['true', 1, 0, null, undefined])
})

test('a number must be a whole number inside its limits', () => {
  checkAll(days, [1, 7, 90], [0, 91, 1.5, '7', NaN, Infinity, null])
  checkAll(atLeastOne, [1, 2 ** 53 - 1], [0, -1, 2 ** 53, 1e300])
  assert.equal(checkSetting(days, 91), 'The value must be a whole number from 1 to 90.')
  assert.equal(checkSetting(atLeastOne, 0), 'The value must be a whole number of at least 1.')
})

test('a number too large to store gets a message that names the upper limit', () => {
  assert.equal(checkSetting(atLeastOne, 2 ** 53), 'The value must be a whole number from 1 to 9007199254740991.')
  assert.equal(checkSetting(settingDefinitions.maxFileSizeBytes, 10_737_418_240_000_000), 'The value must be a whole number from 1073741824 to 9007199254740991.')
  assert.equal(checkSetting(days, 1e300), 'The value must be a whole number from 1 to 90.')
})

test('a dropdown must be the value of one of its options', () => {
  const edits = settingDefinitions.edits
  checkAll(edits, ['both', 'edit', 'original'], ['', 'Both', 'edits', 'both ', 1, null])
  assert.equal(checkSetting(edits, 'all'), 'The value must be one of both, edit, original.')
})

test('a photo path can use the known variables and plain text', () => {
  checkAll(
    photoPath,
    [
      '{USER_ID}/{YYYY}/{MM}/{FILENAME}',
      '{USER_ID}-{USER_NAME}/{YYYY}',
      'Family photos/{ASSET_ID}',
      '{USER_ID}/{YYYY}/{MM}/{DD}/{FILENAME}',
      'My_photos-2026.backup/{FILENAME}',
      '.hidden/{FILENAME}',
      'photos/{FILENAME} ',
      'Photos Inc./{FILENAME}',
      '{USER_ID}/.incoming/{FILENAME}',
      '.incoming',
      'a'.repeat(200),
    ],
    [],
  )
})

test('a photo path refuses what the rules rule out', () => {
  const refused: [string, string][] = [
    ['', `can't be empty`],
    ['/{USER_ID}/{FILENAME}', `can't start with /`],
    ['{USER_ID}/../{FILENAME}', 'two periods'],
    ['a..b/{FILENAME}', 'two periods'],
    ['{USER_ID}/{YEAR}', `{YEAR} isn't a photo path variable`],
    ['{userid}/{FILENAME}', '{userid} isn'],
    ['{USER_ID/{FILENAME}', `{ or } that isn't part of a variable`],
    ['{USER_ID}}/{FILENAME}', `{ or } that isn't part of a variable`],
    ['}{USER_ID}', `{ or } that isn't part of a variable`],
    ['.incoming/{FILENAME}', 'Pawlaroid uses that folder itself'],
    ['.Incoming/{FILENAME}', 'Pawlaroid uses that folder itself'],
    ['.INCOMING/{USER_ID}/{FILENAME}', 'Pawlaroid uses that folder itself'],
    ['.incoming./{FILENAME}', 'Pawlaroid uses that folder itself'],
    ['.incoming /{FILENAME}', 'Pawlaroid uses that folder itself'],
    ['{USER_ID}:{FILENAME}', 'only the letters'],
    ['{USER_ID}\\{FILENAME}', 'only the letters'],
  ]
  for (const [path, reason] of refused) {
    assert.ok(checkSetting(photoPath, path)?.includes(reason), `${path} should be refused for: ${reason}`)
  }
})

test('a photo path refuses names that would break on disk', () => {
  checkAll(
    photoPath,
    [],
    [
      '{USER_ID}//{FILENAME}',
      '{USER_ID}/{FILENAME}/',
      '/',
      '.',
      ' ',
      '   ',
      './{FILENAME}',
      '{USER_ID}/ /{FILENAME}',
      '{USER_ID}/. /{FILENAME}',
      '{USER_ID}/{FILENAME}/ ',
      'a'.repeat(201),
    ],
  )
})

test('a photo path refuses newlines and whitespace other than a space', () => {
  checkAll(photoPath, [], ['a/{FILENAME}\n', '\n', 'a\n/{FILENAME}', 'a\r/{FILENAME}', 'a\t/{FILENAME}', 'a b/{FILENAME}', '{USER_ID} /{FILENAME}'])
})

test('a photo path refuses letters outside A to Z, however they are written', () => {
  checkAll(photoPath, [], ['Café/{FILENAME}', 'Café/{FILENAME}', 'Ф/{FILENAME}', '写真/{FILENAME}', '\u{1d7d8}/{FILENAME}', 'Ａ/{FILENAME}', 'a​b/{FILENAME}'])
})

test('a value that is not a string is not a photo path', () => {
  checkAll(photoPath, [], [null, undefined, 1, ['a'], { a: 1 }])
  for (const value of [5, null, ['a']]) assert.equal(checkSetting(photoPath, value), 'The photo path has to be text.')
})
