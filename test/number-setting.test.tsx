import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { BackupSettingsPage } from '../web/backup-settings/backup-settings-page.tsx'

const gibibyte = 1024 ** 3
const interval = { key: 'interval', type: 'number', name: 'Interval', description: 'How often.', value: 7, min: 1, max: 90, unit: 'days' }
const size = { key: 'size', type: 'number', name: 'Size', description: 'The largest.', value: 50 * gibibyte, min: gibibyte, unit: 'bytes' }

let sent: unknown[]
let answer: (response: Response) => Promise<void>

beforeEach(() => { sent = [] })
afterEach(() => mock.restoreAll())

const settle = () => act(() => new Promise<void>((done) => setImmediate(done)))
const settingsWith = (setting: object) => ({ settings: [{ sections: [{ id: 'sync', name: 'Sync', description: '', settings: [setting] }] }] })

async function openField(setting: typeof interval | typeof size) {
  mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    if (init.method !== 'PUT') return Promise.resolve(Response.json(url === '/api/v1/me' ? { user: { isAdmin: true } } : settingsWith(setting)))
    sent.push(JSON.parse(init.body as string))
    return new Promise<Response>((resolve) => {
      answer = (response) => {
        resolve(response)
        return settle()
      }
    })
  })
  render(<BackupSettingsPage />)
  await settle()
  fireEvent.click(screen.getByRole('button', { name: `Change ${setting.name}` }))
}

const field = () => screen.getByRole<HTMLInputElement>('textbox')
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Save/ })
const type = (value: string) => fireEvent.input(field(), { target: { value } })
const texts = (selector: string) => [...document.querySelectorAll(selector)].map((element) => element.textContent)
const note = () => texts('.setting-form [role="alert"], .setting-hint')

test('the field has the value, its unit and its range', async () => {
  await openField(interval)
  assert.deepEqual([field().value, field().inputMode, texts('.setting-unit'), note()], ['7', 'numeric', ['days'], ['', '1 to 90 days']])
  assert.ok(screen.queryByRole('textbox', { name: 'Interval', description: 'How often. 1 to 90 days' }) !== null)
})

test('each mistake shows in place of the range, and Save is off until the number is allowed and different', async () => {
  await openField(interval)
  for (const [text, message] of Object.entries({ '': 'Enter a number.', '7.5': 'Enter a whole number.', '91': 'Enter 1 to 90 days.' })) {
    type(text)
    assert.deepEqual([note(), field().getAttribute('aria-invalid'), save().disabled], [[message], 'true', true])
  }
  type(' 07 ')
  assert.deepEqual([note(), save().disabled], [['', '1 to 90 days'], true])
  type(' 14 ')
  assert.equal(save().disabled, false)
})

test('a size is typed in GiB and sent in bytes', async () => {
  await openField(size)
  type('100')
  fireEvent.click(save())
  await settle()
  assert.deepEqual([field().readOnly, save().disabled], [true, false])
  await answer(Response.json(settingsWith({ ...size, value: 100 * gibibyte })))
  assert.deepEqual(sent, [{ settings: [{ key: 'size', value: 107374182400 }] }])
  assert.deepEqual(texts('dd > span'), ['100 GiB'])
})

test("a size that isn't a whole number of GiB can't be saved until it's changed", async () => {
  await openField({ ...size, value: 1500000000 })
  assert.deepEqual([field().value, note()], ['1.3969838619232178', ['', '1 GiB or more']])
  assert.equal(save().disabled, true)
  fireEvent.submit(field().form!)
  assert.deepEqual(sent, [])
})

test('a failed save keeps the typed value and says why in place of the range', async () => {
  await openField(interval)
  type('14')
  fireEvent.click(save())
  await settle()
  await answer(Response.json({ error: 'The disk is full.' }, { status: 500 }))
  assert.deepEqual([field().value, field().readOnly, save().disabled], ['14', false, false])
  assert.deepEqual(note(), ['The disk is full.'])
})
