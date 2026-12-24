import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { filePath, fillTemplate } from '../server/photos/photo-path.ts'
import { checkSetting, photoPathVariables } from '../server/settings/check-setting.ts'
import { settingDefinitions } from '../server/settings/setting-definitions.ts'
import { pathExample, pathParts, pathProblem, pathVariables, pathWarning } from '../web/backup-settings/photo-path-rules.ts'

const serverProblem = (path: string) => checkSetting(settingDefinitions.photoPath, path)

test('the variables are the ones the server knows', () => {
  assert.deepEqual(pathVariables.map(({ text }) => text), photoPathVariables)
})

test('a path the server takes has no problem', () => {
  for (const path of [
    settingDefinitions.photoPath.default, photoPathVariables.join(''), 'My_photos-2026.backup/a', '.hidden/a', ' a/Photos Inc./b ',
    'a/.incoming/b', '.incoming', '.incoming2/a', 'a'.repeat(200),
  ]) assert.deepEqual([path, pathProblem(path), serverProblem(path)], [path, undefined, undefined])
})

test("a path that breaks one of the main rules gets the message that lists them", () => {
  const message = "Use only the variables below, letters, numbers, spaces and . _ - /. It can't start with / or contain two dots in a row."
  for (const path of [
    '', '/', '/a', '..', 'a/../b', 'a..b', '{YEAR}', '{user_id}', '{}', '{', '}', '{USER_ID/{MM}', '{{MM}}', 'a{', 'a:b', 'a\\b', 'a\n', 'a\tb', 'Café', '写真', 'a b',
  ]) assert.deepEqual([path, pathProblem(path), typeof serverProblem(path)], [path, message, 'string'])
})

test("the server's other rules get the server's own messages", () => {
  for (const path of [
    'a'.repeat(201), 'a//b', 'a/', '.', ' ', './a', 'a/ /b', 'a/. /b', 'a/ ',
    '.incoming/a', '.Incoming/a', '.incoming./a', '.incoming . /a',
  ]) {
    assert.equal(typeof serverProblem(path), 'string')
    assert.equal(pathProblem(path), serverProblem(path))
  }
})

test('only a path with neither user variable gets the warning', () => {
  assert.equal(pathWarning('{YYYY}/{FILENAME}'), "Everyone's photos will share the same folders. Add {USER_ID} or {USER_NAME} to keep each account's apart.")
  assert.deepEqual(['{USER_ID}/a', 'a/{USER_NAME}'].map(pathWarning), [undefined, undefined])
})

test('the example is where the server would save the sample photo', () => {
  const photo = { type: 'photo', originalFilename: 'IMG_1234.HEIC', uti: 'public.heic' } as const
  const asset = { ...photo, id: 5821, takenAt: Date.parse('2026-12-06T12:00:00Z'), takenOffsetMinutes: 0, createdAt: 0 }
  assert.equal(pathExample(settingDefinitions.photoPath.default), '/photos/1/2026/12/IMG_1234.HEIC')
  for (const path of [photoPathVariables.join('/'), 'Photos Inc. /{USER_NAME} . ', 'a.b c/{DD}']) {
    assert.equal(pathExample(path), `/photos/${filePath(fillTemplate(path, asset, { id: 1, username: 'alex' }), photo)}`)
  }
})

test('the parts keep all of the text and give only known variables an example', () => {
  const parts = pathParts('a {MM}{DD}/{YEAR}').map(({ text, example }) => [text, example])
  assert.deepEqual(parts, [['a ', undefined], ['{MM}', '12'], ['{DD}', '06'], ['/', undefined], ['{YEAR}', undefined]])
})
