import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { BackupSettingsPage } from '../web/backup-settings/backup-settings-page.tsx'

const gibibyte = 1024 ** 3
const path = { key: 'path', type: 'photoPath', name: 'Path', description: 'Where photos go.', value: '{USER_ID}/My photos/{YYYY}-{MM}/{FILENAME}' }
const edits = {
  key: 'edits', type: 'dropdown', name: 'Edits', description: 'What to back up.', value: 'edit',
  options: [{ value: 'both', name: 'Original and edit', description: '' }, { value: 'edit', name: 'Just the edit', description: '' }],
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
    { head: ['Uploads', 'What is backed up.'], rows: [['Videos', ''], ['BurstsEvery frame.', ''], ['Edits', 'Just the edit']] },
    { head: ['Files', 'How photos are stored.'], rows: [['Path', path.value]] },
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

test("someone who isn't an admin doesn't see the sections only admins can change", async () => {
  await openPage([files, uploads], false)
  assert.deepEqual(texts('h2'), ['Uploads'])
})

test('a number shows with its unit, and a size in GiB', async () => {
  const number = (value: number, unit?: string) => ({ key: `${value} ${unit}`, type: 'number', name: 'Number', value, unit })
  await openPage([{ ...uploads, settings: [number(7, 'days'), number(1, 'days'), number(50 * gibibyte, 'bytes'), number(1.5 * gibibyte, 'bytes'), number(3)] }])
  assert.deepEqual(texts('dd'), ['7 days', '1 day', '50 GiB', '1.5 GiB', '3'])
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
