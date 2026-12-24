import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import type { Window as HappyWindow } from 'happy-dom'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { BackupSettingsPage } from '../web/backup-settings/backup-settings-page.tsx'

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
