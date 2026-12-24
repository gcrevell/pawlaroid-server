import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import type { Window as HappyWindow } from 'happy-dom'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import type { SettingKey, SettingValue } from '../web/api/types.ts'
import { BackupSettingsPage } from '../web/backup-settings/backup-settings-page.tsx'
import { useSettings } from '../web/backup-settings/use-settings.ts'

const user = { id: 1, username: 'alex', isAdmin: true, createdAt: '2026-11-02T09:20:00.000Z' }

let answer: () => Response
let requested: string[]
let assigned: string[]

beforeEach(() => {
  answer = () => Response.json({ settings: [] })
  requested = []
  assigned = [];
  (window as unknown as HappyWindow).happyDOM.setURL('http://192.168.1.20:7875/settings/backup-settings')
  mock.method(location, 'assign', (url: string) => { assigned.push(url) })
  mock.method(globalThis, 'fetch', (path: string) => {
    requested.push(path)
    return Promise.resolve(path === '/api/v1/me' ? Response.json({ user }) : answer())
  })
})

afterEach(() => mock.restoreAll())

const settle = () => act(() => new Promise<void>((done) => setImmediate(done)))
const liveText = () => document.querySelector('[aria-live="polite"]')?.textContent

test('it loads the settings, then shows the title and the tabs', async () => {
  render(<BackupSettingsPage />)
  assert.equal(liveText(), 'Loading your settings')
  await settle()
  assert.deepEqual(requested, ['/api/v1/me', '/api/v1/settings'])
  assert.equal(liveText(), '')
  assert.ok(screen.queryByRole('heading', { name: 'Settings' }) !== null)
  const tabs = screen.getByRole('navigation', { name: 'Settings pages' })
  const open = [...tabs.querySelectorAll('[aria-current="page"]')].map((tab) => [tab.textContent, tab.getAttribute('href')])
  assert.deepEqual(open, [['Backup settings', '/settings/backup-settings']])
})

test('a failed load shows an error, and Try again loads the settings', async () => {
  answer = () => Response.json({ error: 'The server is busy.' }, { status: 503 })
  render(<BackupSettingsPage />)
  await settle()
  assert.equal(liveText(), "Couldn't load your settingsThe server is busy.")

  answer = () => Response.json({ settings: [] })
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await settle()
  assert.equal(liveText(), '')
  assert.equal(requested.length, 4)
  assert.ok(document.activeElement === screen.getByRole('heading', { name: 'Settings' }))
})

test('a 401 goes to sign in', async () => {
  answer = () => Response.json({ error: 'Sign in first.' }, { status: 401 })
  render(<BackupSettingsPage />)
  await settle()
  assert.deepEqual(assigned, ['/auth/login'])
})

interface Save {
  init: RequestInit
  reply: (response: Response) => Promise<void>
  fail: () => Promise<void>
}

let saves: Save[]
let page: ReturnType<typeof useSettings>

function Settings() {
  page = useSettings()
  return null
}

const settingsWith = (values: object) => ({
  settings: [{ id: 'backup', sections: [{ id: 'uploads', settings: Object.entries(values).map(([key, value]) => ({ key, type: 'boolean', value: value as boolean })) }] }],
})
const change = (key: SettingKey, value: SettingValue) => act(() => { page.save(key, value) })
const sent = () => saves.map(({ init }) => init.body)
const body = (key: string, value: SettingValue) => JSON.stringify({ settings: [{ key, value }] })
const values = () => page.state.status === 'ready'
  ? Object.fromEntries(page.state.sections.flatMap((section) => section.settings).map(({ key, value }) => [key, value]))
  : page.state.status

async function openSettings(loaded: object) {
  answer = () => Response.json(settingsWith(loaded))
  saves = []
  const load = globalThis.fetch as unknown as (path: string) => Promise<Response>
  mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => init.method !== 'PUT' ? load(path) : new Promise<Response>((resolve, reject) => {
    const finish = (how: () => void) => { how(); return settle() }
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error))
    saves.push({ init, reply: (response) => finish(() => resolve(response)), fail: () => finish(() => reject(new TypeError('Failed to fetch'))) })
  }))
  const view = render(<Settings />)
  await settle()
  return view
}

test('a change shows at once, sends only that setting, and takes every value from the answer', async () => {
  await openSettings({ videos: true, screenshots: true })
  await change('videos', false)
  assert.deepEqual(values(), { videos: false, screenshots: true })
  assert.deepEqual([saves[0].init.method, saves[0].init.headers, saves[0].init.body], ['PUT', { 'Content-Type': 'application/json' }, body('videos', false)])
  await saves[0].reply(Response.json(settingsWith({ videos: false, screenshots: false })))
  assert.deepEqual(values(), { videos: false, screenshots: false })
  assert.deepEqual(page.statuses, { videos: { step: 'saved' } })
})

test('a failure puts the old value back and says why, until the next change', async () => {
  await openSettings({ videos: true })
  await change('videos', false)
  await saves[0].fail()
  assert.deepEqual(values(), { videos: true })
  assert.deepEqual(page.statuses.videos, { step: 'failed', error: "Couldn't save this. The server didn't answer." })

  await change('videos', false)
  assert.equal(page.statuses.videos?.step, 'saving')
  await saves[1].reply(Response.json({ error: 'The disk is full.' }, { status: 500 }))
  assert.deepEqual(values(), { videos: true })
  assert.deepEqual(page.statuses.videos, { step: 'failed', error: 'The disk is full.' })
})

for (const first of ['saved', 'failed']) {
  test(`two quick changes are sent one after the other and end on the second, with the first ${first}`, async () => {
    await openSettings({ videos: true })
    await change('videos', false)
    await change('videos', true)
    assert.deepEqual(sent(), [body('videos', false)])
    await (first === 'saved' ? saves[0].reply(Response.json(settingsWith({ videos: false }))) : saves[0].fail())
    assert.deepEqual(values(), { videos: true })
    assert.equal(page.statuses.videos?.step, 'saving')
    assert.deepEqual(sent(), [body('videos', false), body('videos', true)])
    await saves[1].reply(Response.json(settingsWith({ videos: true })))
    assert.deepEqual(values(), { videos: true })
    assert.deepEqual(page.statuses.videos, { step: 'saved' })
  })
}

test("an answer doesn't undo another setting that's still being saved, and a failure goes back to the last saved value", async () => {
  await openSettings({ videos: true, screenshots: true })
  await change('videos', false)
  await change('screenshots', false)
  await saves[0].reply(Response.json(settingsWith({ videos: false, screenshots: true })))
  assert.deepEqual(values(), { videos: false, screenshots: false })
  await saves[1].fail()
  assert.deepEqual(values(), { videos: false, screenshots: true })
})

test('a save the server never answers fails after 10 seconds, and the next one is sent', async () => {
  const limits: { ms: number, end: AbortController }[] = []
  mock.method(AbortSignal, 'timeout', (ms: number) => {
    const end = new AbortController()
    limits.push({ ms, end })
    return end.signal
  })
  await openSettings({ videos: true, screenshots: true })
  await change('videos', false)
  await change('screenshots', false)
  assert.equal(limits[0].ms, 10_000)
  limits[0].end.abort(new DOMException('Too long', 'TimeoutError'))
  await settle()
  assert.deepEqual(values(), { videos: true, screenshots: false })
  assert.deepEqual(page.statuses.videos, { step: 'failed', error: "Couldn't save this. The server didn't answer." })
  assert.deepEqual(sent(), [body('videos', false), body('screenshots', false)])
})

test('leaving the page stops the save, and sends nothing after it', async () => {
  const view = await openSettings({ videos: true, screenshots: true })
  await change('videos', false)
  await change('screenshots', false)
  const before = page
  await act(() => view.unmount())
  assert.ok(saves[0].init.signal?.aborted)
  await saves[0].reply(Response.json(settingsWith({ videos: false, screenshots: true })))
  assert.equal(saves.length, 1)
  assert.ok(page === before)
})
