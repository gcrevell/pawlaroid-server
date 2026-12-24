import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { BackupSettingsPage } from '../web/backup-settings/backup-settings-page.tsx'

const gibibyte = 1024 ** 3
const path = { key: 'path', type: 'photoPath', name: 'Path', description: 'Where photos go.', value: '{USER_ID}/My photos/{YYYY}-{MM}/{FILENAME}' }
const edits = {
  key: 'edits', type: 'dropdown', name: 'Edits', description: 'What to back up.', value: 'edit',
  options: [
    { value: 'both', name: 'Original and edit', description: 'Both are kept.' },
    { value: 'edit', name: 'Just the edit', description: 'It replaces the original.', warning: 'The original is deleted.' },
  ],
}
const files = { id: 'files', name: 'Files', icon: 'folder', description: 'How photos are stored.', adminOnly: true, settings: [path] }
const uploads = {
  id: 'uploads', name: 'Uploads', icon: 'upload', description: 'What is backed up.',
  settings: [
    { key: 'videos', type: 'boolean', name: 'Videos', value: true },
    { key: 'bursts', type: 'boolean', name: 'Bursts', description: 'Every frame.', value: false },
    edits,
  ],
}

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
})

async function openPage(sections: object[], isAdmin = true) {
  const answers: Record<string, object> = {
    '/api/v1/me': { user: { id: 1, username: 'alex', isAdmin, createdAt: '2026-11-02T09:20:00.000Z' } },
    '/api/v1/settings': { settings: [{ id: 'backup', name: 'Backup settings', icon: 'upload', sections }] },
  }
  mock.method(globalThis, 'fetch', (url: string) => Promise.resolve(Response.json(answers[url])))
  render(<BackupSettingsPage />)
  await act(() => new Promise<void>((done) => setImmediate(done)))
}

const texts = (selector: string, within: ParentNode = document) => [...within.querySelectorAll(selector)].map((element) => element.textContent)
const shown = () => [...document.querySelectorAll('section')].map((section) => ({
  head: texts('h2, h2 + p', section),
  rows: [...section.querySelectorAll('dl > div')].map((row) => texts('dt, dd', row)),
}))

const videos = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Videos' })
const settle = () => act(() => new Promise<void>((done) => setImmediate(done)))
const tick = (ms: number) => act(() => { mock.timers.tick(ms) })
const said = (role: string) => texts(`[role="${role}"]`, videos().closest('.settings-row')!)

async function flipVideos(answer: () => Response) {
  mock.method(globalThis, 'fetch', () => Promise.resolve().then(answer))
  fireEvent.click(videos())
  await settle()
}

const savedAs = (value: boolean) => () => Response.json({ settings: [{ sections: [{ ...uploads, settings: [{ ...uploads.settings[0], value }] }] }] })

test('an admin sees every section and setting in the order the API sends them, with a description only for on and off', async () => {
  await openPage([uploads, files])
  assert.deepEqual(shown(), [
    { head: ['Uploads', 'What is backed up.'], rows: [['Videos', ''], ['BurstsEvery frame.', ''], ['Edits', 'Just the editOriginal and editBoth are kept.Just the editIt replaces the original.', 'The original is deleted.']] },
    { head: ['Files', 'How photos are stored.'], rows: [['Path', `${path.value}Change`]] },
  ])
})

test('a setting that is on or off is a switch with its name and description', async () => {
  await openPage([uploads])
  assert.equal(videos().checked, true)
  assert.equal(screen.getByRole<HTMLInputElement>('switch', { name: 'Bursts', description: 'Every frame.' }).checked, false)
})

test('Saved shows for 2 seconds, counted again from the next save', async () => {
  await openPage([uploads])
  assert.deepEqual([said('status'), said('alert')], [[''], ['']])
  mock.timers.enable({ apis: ['setTimeout'] })
  await flipVideos(savedAs(false))
  assert.equal(videos().checked, false)
  assert.deepEqual(said('status'), ['Saved'])
  await tick(1500)
  await flipVideos(savedAs(true))
  await tick(1999)
  assert.deepEqual(said('status'), ['Saved'])
  await tick(1)
  assert.deepEqual(said('status'), [''])
})

test('a failed save flips the switch back and shows why, until the next change', async () => {
  await openPage([uploads])
  await flipVideos(() => { throw new TypeError('Failed to fetch') })
  assert.equal(videos().checked, true)
  assert.deepEqual([said('status'), said('alert')], [[''], ["Couldn't save this. The server didn't answer."]])

  await flipVideos(() => Response.json({ error: 'The disk is full.' }, { status: 500 }))
  assert.deepEqual(said('alert'), ['The disk is full.'])

  await flipVideos(savedAs(false))
  assert.deepEqual([said('status'), said('alert')], [['Saved'], ['']])
})

const editsButton = () => screen.getByRole('button', { name: /^Edits/ })
const warning = () => document.querySelector('.settings-row-below')!
const warningText = () => warning().textContent

async function pickEdits(name: string, answer: () => Response) {
  const fetch = mock.method(globalThis, 'fetch', () => Promise.resolve().then(answer))
  fireEvent.click(editsButton())
  fireEvent.click(screen.getByRole('option', { name }))
  await settle()
  return fetch.mock.calls.map(({ arguments: [, init] }) => init?.body)
}

const editsSavedAs = (value: string) => () => Response.json({ settings: [{ sections: [{ ...uploads, settings: [{ ...edits, value }] }] }] })

test('picking an option saves its value', async () => {
  await openPage([uploads])
  assert.deepEqual(await pickEdits('Original and edit', editsSavedAs('both')), [JSON.stringify({ settings: [{ key: 'edits', value: 'both' }] })])
  assert.equal(editsButton().textContent, 'Original and edit')
  assert.deepEqual(texts('[role="status"]', editsButton().closest('.settings-row')!), ['Saved', ''])
})

test("the chosen option's warning shows under the row in a live region that was already there, and the others show none", async () => {
  await openPage([uploads])
  const region = warning().firstElementChild
  assert.equal(warningText(), 'The original is deleted.')
  await pickEdits('Original and edit', editsSavedAs('both'))
  assert.equal(warningText(), '')
  await pickEdits('Just the edit', editsSavedAs('edit'))
  assert.equal(warningText(), 'The original is deleted.')
  assert.ok(warning().firstElementChild === region && region?.getAttribute('role') === 'status')
})

test("a failed pick goes back to the old option and to its warning or none", async () => {
  const fail = () => Response.json({ error: 'The disk is full.' }, { status: 500 })
  await openPage([uploads])
  await pickEdits('Original and edit', fail)
  assert.deepEqual([editsButton().textContent, warningText()], ['Just the edit', 'The original is deleted.'])

  await pickEdits('Original and edit', editsSavedAs('both'))
  await pickEdits('Just the edit', fail)
  assert.deepEqual([editsButton().textContent, warningText()], ['Original and edit', ''])
})

const recordings = {
  key: 'recordings', type: 'boolean', name: 'Screen recordings', value: true,
  disabledWhen: { key: 'videos', is: false, message: 'Skipped while Videos is off.' },
}
const media = { ...uploads, id: 'media', name: 'Media', settings: [recordings] }
const recordingsSwitch = (description: string) => {
  const { disabled, checked } = screen.getByRole<HTMLInputElement>('switch', { name: 'Screen recordings', description })
  return { disabled, checked }
}

test('a setting turned off by another says why at once, and keeps its own value for when that one is back on', async () => {
  await openPage([uploads, media])
  assert.deepEqual(recordingsSwitch(''), { disabled: false, checked: true })

  mock.method(globalThis, 'fetch', () => new Promise(() => {}))
  fireEvent.click(videos())
  await settle()
  assert.deepEqual(recordingsSwitch('Skipped while Videos is off.'), { disabled: true, checked: true })
  fireEvent.click(videos())
  await settle()
  assert.deepEqual(recordingsSwitch(''), { disabled: false, checked: true })
})

test('a setting is back on when turning off the one it depends on fails', async () => {
  await openPage([uploads, media])
  await flipVideos(() => Response.json({ error: 'The disk is full.' }, { status: 500 }))
  assert.deepEqual(recordingsSwitch(''), { disabled: false, checked: true })
})

test("a list turned off by another setting says why and can't be opened", async () => {
  await openPage([{ ...uploads, settings: [{ ...uploads.settings[0], value: false }, { ...edits, disabledWhen: recordings.disabledWhen }] }])
  assert.equal((editsButton() as HTMLButtonElement).disabled, true)
  assert.deepEqual(texts('.setting-description', editsButton().closest('.settings-row')!), ['Skipped while Videos is off.'])
})

test('a setting turned off while its own save is out still says how that went', async () => {
  await openPage([uploads, media])
  const answers: ((answer: Response) => void)[] = []
  mock.method(globalThis, 'fetch', () => new Promise<Response>((resolve) => { answers.push(resolve) }))
  fireEvent.click(screen.getByRole('switch', { name: 'Screen recordings' }))
  fireEvent.click(videos())
  await settle()
  assert.deepEqual(recordingsSwitch('Skipped while Videos is off.'), { disabled: true, checked: false })

  answers[0](Response.json({ error: 'The disk is full.' }, { status: 500 }))
  await settle()
  assert.deepEqual(recordingsSwitch('Skipped while Videos is off.'), { disabled: true, checked: true })
  assert.deepEqual(texts('[role="alert"]').filter(Boolean), ['The disk is full.'])
})

const interval = { key: 'interval', type: 'number', name: 'Full sync interval', value: 7, unit: 'days', info: 'It compares everything.' }
const about = () => screen.getByRole('button', { name: 'About Full sync interval' })
const expanded = () => about().getAttribute('aria-expanded')
const infoSaid = () => texts('.setting-info [role="status"]')

test('only a setting with info has the button, which opens its text, and Escape closes it and returns focus', async () => {
  await openPage([{ ...uploads, settings: [...uploads.settings, interval] }])
  assert.equal(screen.getAllByRole('button', { name: /^About/ }).length, 1)
  assert.deepEqual([expanded(), infoSaid()], ['false', ['']])
  fireEvent.click(about())
  await settle()
  assert.deepEqual([expanded(), infoSaid()], ['true', ['It compares everything.']])
  fireEvent.keyDown(document.body, { key: 'Escape' })
  assert.deepEqual([expanded(), infoSaid()], ['false', ['']])
  assert.ok(document.activeElement === about())
})

test('a press or focus elsewhere closes the info, and one on its text leaves it open', async () => {
  await openPage([{ ...uploads, settings: [...uploads.settings, interval] }])
  fireEvent.click(about())
  await settle()
  fireEvent.pointerDown(document.querySelector('.setting-info-bubble')!)
  assert.equal(expanded(), 'true')
  fireEvent.pointerDown(document.body)
  assert.equal(expanded(), 'false')

  fireEvent.click(about())
  await settle()
  assert.ok(document.activeElement === document.body) // as in Safari, which doesn't focus a clicked button
  await act(() => { videos().focus() })
  assert.equal(expanded(), 'false')
})

for (const { room, top, height, placement } of [
  { room: 'below', top: 300, height: 110, placement: 'below' },
  { room: 'only above', top: innerHeight - 100, height: 110, placement: 'above' },
  { room: 'nowhere', top: 300, height: innerHeight, placement: 'below' },
]) {
  test(`the info opens ${placement} when there's room ${room}`, async () => {
    await openPage([{ ...uploads, settings: [interval] }])
    mock.method(Element.prototype, 'getBoundingClientRect', function (this: Element) {
      return this.tagName === 'BUTTON' ? new DOMRect(0, top, 24, 24) : new DOMRect(0, top + 32, 300, height)
    })
    fireEvent.click(about())
    await settle()
    assert.equal(document.querySelector('.setting-info')!.getAttribute('data-placement'), placement)
  })
}

test("someone who isn't an admin doesn't see the sections only admins can change", async () => {
  await openPage([files, uploads], false)
  assert.deepEqual(texts('h2'), ['Uploads'])
})

test('a number shows with its unit, and a size in GiB', async () => {
  const number = (value: number, unit?: string) => ({ key: `${value} ${unit}`, type: 'number', name: 'Number', value, unit })
  await openPage([{ ...uploads, settings: [number(7, 'days'), number(1, 'days'), number(50 * gibibyte, 'bytes'), number(1.5 * gibibyte, 'bytes'), number(3)] }])
  assert.deepEqual(texts('dd > span'), ['7 days', '1 day', '50 GiB', '1.5 GiB', '3'])
})

test('the photo path is split after each slash, with its variables kept whole', async () => {
  await openPage([files])
  assert.deepEqual(texts('.path-segment'), ['{USER_ID}/', 'My photos/', '{YYYY}-{MM}/', '{FILENAME}'])
  assert.deepEqual(texts('.path-variable'), ['{USER_ID}', '{YYYY}', '{MM}', '{FILENAME}'])
})

test("a type the page doesn't know is left out", async () => {
  await openPage([{ ...uploads, settings: [{ key: 'color', type: 'color', name: 'Color', value: 'red' }, edits] }])
  assert.deepEqual(texts('dt'), ['Edits'])
})
