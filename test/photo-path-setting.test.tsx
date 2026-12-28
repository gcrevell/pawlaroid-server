import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { BackupSettingsPage } from '../web/backup-settings/backup-settings-page.tsx'

const setting = { key: 'path', type: 'photoPath', name: 'Path', description: 'Where photos go.', value: '{USER_ID}/{YYYY}/{MM}/{FILENAME}' }
const settingsWith = (value: string) => ({ settings: [{ sections: [{ id: 'files', name: 'Files', description: '', settings: [{ ...setting, value }] }] }] })

let sent: string[]

const settle = () => act(() => new Promise<void>((done) => setImmediate(done)))

beforeEach(async () => {
  sent = []
  mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    if (init.method !== 'PUT') return Promise.resolve(Response.json(url === '/api/v1/me' ? { user: { isAdmin: true } } : settingsWith(setting.value)))
    const { settings: [{ value }] } = JSON.parse(init.body as string) as { settings: [{ value: string }] }
    sent.push(value)
    return Promise.resolve(Response.json(settingsWith(value)))
  })
  render(<BackupSettingsPage />)
  await settle()
  fireEvent.click(screen.getByRole('button', { name: 'Change Path' }))
})
afterEach(() => mock.restoreAll())

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Path' })
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save Path' })
const type = (value: string) => fireEvent.input(field(), { target: { value } })
const text = (selector: string) => document.querySelector(selector)?.textContent
const error = () => text('.setting-form [role="alert"]')
const warning = () => text('.setting-form [role="status"]')

test("the example follows what's typed", () => {
  assert.deepEqual([field().value, text('.path-example')], [setting.value, 'Example /photos/1/2026/12/IMG_1234.HEIC'])
  type('{USER_NAME}/Trip {YEAR}/{DD}')
  assert.equal(text('.path-example'), 'Example /photos/alex/Trip {YEAR}/06.HEIC')
})

test('a path that breaks a rule shows the message and turns Save off', async () => {
  assert.deepEqual([error(), save().disabled], ['', true])
  type('/{YYYY}')
  assert.match(error()!, /^Use only the variables below/)
  assert.deepEqual([field().getAttribute('aria-invalid'), save().disabled, warning()], ['true', true, ''])
  fireEvent.keyDown(field(), { key: 'Enter' })
  await settle()
  assert.deepEqual(sent, [])
  type('{USER_ID}/{YYYY}')
  assert.deepEqual([error(), field().getAttribute('aria-invalid'), save().disabled], ['', 'false', false])
})

test('a path that ends in / shows the message only once someone tries to save it', async () => {
  const explained = () => [error() !== '', field().getAttribute('aria-invalid'), save().disabled]
  type('{USER_ID}/')
  assert.deepEqual(explained(), [false, 'false', false])
  save().focus()
  fireEvent.click(save())
  await settle()
  assert.match(error()!, /end with a \/\.$/)
  assert.deepEqual([explained(), sent, document.activeElement === field()], [[true, 'true', true], [], true])
  type('{USER_ID}/a/')
  assert.deepEqual(explained(), [false, 'false', false])
  type('{USER_ID}//')
  assert.deepEqual(explained(), [true, 'true', true])
})

test('a path without either user variable shows the warning and can still be saved', async () => {
  assert.equal(warning(), '')
  type('{YYYY}/{FILENAME}')
  assert.match(warning()!, /^Everyone's photos will share the same folders\./)
  fireEvent.click(save())
  await settle()
  assert.deepEqual(sent, ['{YYYY}/{FILENAME}'])
})

test('Enter saves the path as typed', async () => {
  type(' {USER_ID}/My photos ')
  fireEvent.keyDown(field(), { key: 'Enter' })
  await settle()
  assert.deepEqual(sent, [' {USER_ID}/My photos '])
  assert.equal(text('dd code'), ' {USER_ID}/My photos ')
})
