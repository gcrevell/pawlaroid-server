import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import type { Window as HappyWindow } from 'happy-dom'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { GeneralPage } from '../web/general/general-page.tsx'

const user = { id: 1, username: 'alex', isAdmin: true, createdAt: '2026-11-02T09:20:00.000Z' }
const info = { version: '2026.11.3', setupNeeded: false, publicUrl: 'https://pawlaroid.example.com' }

let answers: Record<string, () => Response>
let assigned: string[]

beforeEach(() => {
  answers = {
    '/api/v1/me': () => Response.json({ user }),
    '/api/v1/info': () => Response.json(info),
  }
  assigned = [];
  (window as unknown as HappyWindow).happyDOM.setURL('http://192.168.1.20:7875/settings')
  mock.method(location, 'assign', (url: string) => { assigned.push(url) })
  mock.method(globalThis, 'fetch', (path: string) => Promise.resolve(answers[path]()))
})

afterEach(() => mock.restoreAll())

const settle = () => act(() => new Promise<void>((done) => setImmediate(done)))
const rows = () => [...document.querySelectorAll('.settings-row')].map((row) => [...row.children].map((cell) => cell.textContent))
const liveText = () => document.querySelector('[aria-live="polite"]')?.textContent

async function openPage() {
  render(<GeneralPage />)
  await settle()
}

test('the rows show the address the page was opened at, the version and the username', async () => {
  render(<GeneralPage />)
  assert.equal(liveText(), 'Loading your server and account')
  await settle()
  assert.equal(liveText(), '')
  assert.ok(screen.getByRole('region', { name: 'Connection' }))
  assert.deepEqual(rows(), [
    ['Server', '192.168.1.20:7875Connected'],
    ['Server version', '2026.11.3'],
    ['Account', 'alex'],
  ])
})

for (const path of ['/api/v1/me', '/api/v1/info']) {
  test(`a failed ${path} request shows an error instead of the Connected pill, and Try again loads the page`, async () => {
    const answer = answers[path]
    answers[path] = () => Response.json({ error: 'The server is busy.' }, { status: 503 })
    await openPage()
    assert.equal(liveText(), "Couldn't load your server and accountThe server is busy.")
    assert.ok(screen.queryByText('Connected') === null)

    answers[path] = answer
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await settle()
    assert.ok(screen.queryByText('Connected') !== null)
    assert.ok(document.activeElement === screen.getByRole('heading', { name: 'Settings' }))
  })
}

test('a 401 goes to sign in', async () => {
  answers['/api/v1/me'] = () => Response.json({ error: 'Sign in first.' }, { status: 401 })
  await openPage()
  assert.deepEqual(assigned, ['/auth/login'])
  assert.ok(screen.queryByText('Connected') === null)
})

test('General is marked as the open tab', async () => {
  await openPage()
  const tabs = screen.getByRole('navigation', { name: 'Settings pages' })
  const open = [...tabs.querySelectorAll('[aria-current="page"]')].map((tab) => [tab.textContent, tab.getAttribute('href')])
  assert.deepEqual(open, [['General', '/settings']])
})
