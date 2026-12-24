import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import type { Window as HappyWindow } from 'happy-dom'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { Plus } from 'lucide-preact'
import { DevicesPage } from '../web/devices/devices-page.tsx'
import { useDevicesPage } from '../web/devices/use-devices-page.ts'

interface Call {
  path: string
  signal: AbortSignal
  reply: (body: unknown, status?: number) => Promise<void>
  fail: () => Promise<void>
}

const user = { id: 1, username: 'alex', isAdmin: true, createdAt: '2026-11-02T09:20:00.000Z' }
const info = { version: 'dev', setupNeeded: false, publicUrl: null }
const device = { id: 4, name: 'Alex’s iPhone', model: 'iPhone17,1', createdAt: '2026-11-02T09:20:00.000Z', lastSeenAt: '2026-11-28T17:40:00.000Z', archivedAt: null, current: false }
const answers: Record<string, unknown> = {
  '/api/v1/me': { user },
  '/api/v1/info': info,
  '/api/v1/devices': { devices: [device] },
}
const paths = Object.keys(answers)
const busy = { error: 'The server is busy.' }

const happyWindow = window as unknown as HappyWindow

let calls: Call[]
let assigned: string[]
let page: ReturnType<typeof useDevicesPage> | undefined

function Probe() {
  page = useDevicesPage()
  return null
}

beforeEach(() => {
  calls = []
  assigned = []
  happyWindow.happyDOM.setURL('http://192.168.1.20:7875/settings/devices')
  mock.method(location, 'assign', (url: string) => { assigned.push(url) })
  mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const settle = (finish: () => void) => act(async () => {
      finish()
      await new Promise((done) => setImmediate(done))
    })
    calls.push({
      path,
      signal: init.signal as AbortSignal,
      reply: (body, status = 200) => settle(() => resolve(Response.json(body, { status }))),
      fail: () => settle(() => reject(new TypeError('Failed to fetch'))),
    })
  }))
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
})

const title = () => screen.getByRole('heading', { name: 'Settings', level: 1 })
const devicesHeading = () => screen.getByRole('heading', { name: 'Devices', level: 2 })
const liveRegion = () => document.querySelector('[aria-live]')
const tryAgain = () => screen.getByRole('button', { name: 'Try again' })
const callTo = (path: string, load = 0) => calls.filter((call) => call.path === path)[load]
const press = async (button: HTMLElement) => {
  fireEvent.click(button)
  await act(() => Promise.resolve())
}

async function answerAll(load = 0) {
  for (const path of paths) await callTo(path, load).reply(answers[path])
}

async function failToLoad(failing = '/api/v1/devices') {
  render(<DevicesPage />)
  await callTo(failing).reply(busy, 503)
}

test('while loading, the page is its title and a Spinner saying "Loading your devices" in a polite live region', () => {
  render(<DevicesPage />)
  assert.equal(title().tagName, 'H1')
  assert.equal(title().getAttribute('tabindex'), '-1')
  const region = liveRegion()
  assert.equal(region?.getAttribute('aria-live'), 'polite')
  assert.equal(region?.textContent, 'Loading your devices')
  assert.ok(region?.querySelector('.labeled-spinner .spinner--lg'))
  assert.ok(document.querySelector('.alert') === null)
  assert.ok(document.querySelector('main button') === null)
})

test('the page asks for who is signed in, the server info and the devices all at once', () => {
  render(<DevicesPage />)
  assert.deepEqual(calls.map((call) => call.path).sort(), [...paths].sort())
  assert.ok(calls.every((call) => !call.signal.aborted))
})

test('the page stays on Loading until all three calls have answered', async () => {
  render(<DevicesPage />)
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await callTo('/api/v1/devices').reply(answers['/api/v1/devices'])
  assert.equal(liveRegion()?.textContent, 'Loading your devices')
  await callTo('/api/v1/info').reply(info)
  assert.equal(liveRegion()?.textContent, '')
})

for (const path of paths) {
  test(`a failed ${path} call fails the page, with the client's message in the live region`, async () => {
    await failToLoad(path)
    const alert = liveRegion()?.querySelector('.alert')
    assert.ok(alert)
    assert.equal(alert.querySelector('.alert-title')?.textContent, "Couldn't load your devices")
    assert.equal(alert.textContent, "Couldn't load your devicesThe server is busy.")
    assert.ok(liveRegion()?.querySelector('.spinner') === null)
  })
}

test('a failed load reads its failure out once: the Alert has no role, and Try again is outside the live region', async () => {
  await failToLoad()
  assert.equal(document.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length, 1)
  assert.equal(document.querySelector('.alert')?.hasAttribute('role'), false)
  assert.ok(!liveRegion()?.contains(tryAgain()))
})

test("a call that can't reach the server fails the page with the client's message", async () => {
  render(<DevicesPage />)
  await callTo('/api/v1/info').fail()
  assert.equal(liveRegion()?.querySelector('.alert span')?.textContent, "Couldn't reach Pawlaroid. Check your connection and try again.")
})

test('the other calls are canceled once one has failed', async () => {
  await failToLoad()
  assert.deepEqual(calls.map((call) => call.signal.aborted), [true, true, true])
})

test('the top bar and the Settings tabs show, with Devices last and marked as the open tab', () => {
  render(<DevicesPage />)
  const tabs = screen.getByRole('navigation', { name: 'Settings pages' })
  const links = [...tabs.querySelectorAll('a')]
  assert.deepEqual(links.map((link) => link.textContent), ['General', 'Backup settings', 'Devices'])
  assert.deepEqual(links.map((link) => link.getAttribute('aria-current')), [null, null, 'page'])
  assert.ok(screen.getByRole('navigation', { name: 'Main' }))
})

test('Try again makes all three calls again, goes back to Loading and moves focus to the title', async () => {
  await failToLoad()
  await press(tryAgain())
  assert.deepEqual(calls.map((call) => call.path).sort(), [...paths, ...paths].sort())
  assert.equal(liveRegion()?.textContent, 'Loading your devices')
  assert.ok(screen.queryByRole('button', { name: 'Try again' }) === null)
  assert.ok(document.activeElement === title())
  assert.ok(calls.slice(3).every((call) => !call.signal.aborted))
})

test('a second failure shows the failure again, and Try again works again', async () => {
  await failToLoad()
  await press(tryAgain())
  await callTo('/api/v1/me', 1).reply({ error: 'Still busy.' }, 503)
  assert.equal(liveRegion()?.querySelector('.alert span')?.textContent, 'Still busy.')
  await press(tryAgain())
  assert.equal(calls.length, 9)
  await answerAll(2)
  assert.equal(liveRegion()?.textContent, '')
})

test('answers from a load that a newer Try again has replaced, still out, change nothing', async () => {
  render(<Probe />)
  await callTo('/api/v1/devices').reply(busy, 503)
  const retry = page?.retry ?? assert.fail('useDevicesPage did not render.')
  await act(() => { retry() })
  await act(() => { retry() })
  assert.deepEqual(calls.map((call) => call.signal.aborted), [true, true, true, true, true, true, false, false, false])
  await answerAll(1)
  assert.deepEqual(page?.state, { status: 'loading' })
})

test('unmounting cancels the calls', async () => {
  const { unmount } = render(<DevicesPage />)
  await act(() => unmount())
  assert.ok(calls.every((call) => call.signal.aborted))
})

test('once the page has loaded, the live region is still there and is empty', async () => {
  render(<DevicesPage />)
  await answerAll()
  assert.equal(liveRegion()?.getAttribute('aria-live'), 'polite')
  assert.equal(liveRegion()?.childNodes.length, 0)
  assert.equal(title().tagName, 'H1')
  assert.ok(screen.queryByRole('button', { name: 'Try again' }) === null)
})

test('once the page has loaded, the pairing address panel is under the title, outside the live region', async () => {
  render(<DevicesPage />)
  await answerAll()
  const panel = screen.getByRole('region', { name: 'Pairing address' })
  assert.equal(panel.querySelector('code')?.textContent, 'http://192.168.1.20:7875')
  assert.ok(devicesHeading().compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING)
  assert.ok(!liveRegion()?.contains(panel))
})

test('the panel is not there while loading or once the load has failed', async () => {
  render(<DevicesPage />)
  assert.ok(screen.queryByRole('region', { name: 'Pairing address' }) === null)
  await callTo('/api/v1/devices').reply(busy, 503)
  assert.ok(screen.queryByRole('region', { name: 'Pairing address' }) === null)
})

const archivedDevice = { ...device, id: 5, name: 'Old iPhone', archivedAt: '2026-11-20T10:00:00.000Z' }

test('once the page has loaded, the device list is under the pairing address panel, outside the live region', async () => {
  render(<DevicesPage />)
  await answerAll()
  const table = screen.getByRole('table', { name: 'Your devices' })
  assert.equal(screen.getByRole('rowheader').textContent, 'Alex’s iPhone')
  assert.ok(screen.getByRole('region', { name: 'Pairing address' }).compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING)
  assert.ok(!liveRegion()?.contains(table))
})

test('last seen counts from when the page loaded, not from when it renders again', async () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-28T17:44:00.000Z') })
  const { rerender } = render(<DevicesPage />)
  await answerAll()
  assert.ok(screen.getByRole('cell', { name: '4 minutes ago' }))
  mock.timers.tick(10 * 60 * 1000)
  rerender(<DevicesPage />)
  assert.ok(screen.getByRole('cell', { name: '4 minutes ago' }))
})

test('the title has a pill beside it with the number of devices, archived ones included, outside the heading', async () => {
  render(<DevicesPage />)
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await callTo('/api/v1/info').reply(info)
  await callTo('/api/v1/devices').reply({ devices: [device, archivedDevice] })
  const pill = document.querySelector('.devices-heading .pill')
  assert.equal(pill?.textContent, '2 devices')
  assert.equal(pill?.querySelector('.visually-hidden')?.textContent, ' devices')
  assert.ok(!devicesHeading().contains(pill ?? null))
  assert.equal(devicesHeading().textContent, 'Devices')
})

test('one device is counted as "1 device"', async () => {
  render(<DevicesPage />)
  await answerAll()
  assert.equal(document.querySelector('.devices-heading .pill')?.textContent, '1 device')
})

test('neither the list nor the count is there while loading or once the load has failed', async () => {
  render(<DevicesPage />)
  assert.ok(screen.queryByRole('table') === null)
  assert.ok(document.querySelector('.pill') === null)
  await callTo('/api/v1/devices').reply(busy, 503)
  assert.ok(screen.queryByRole('table') === null)
  assert.ok(document.querySelector('.pill') === null)
})

test('a page address that phones cannot use puts the warning in the panel’s place, outside the live region', async () => {
  happyWindow.happyDOM.setURL('http://localhost:7875/settings/devices')
  render(<DevicesPage />)
  await answerAll()
  const alert = document.querySelector('.alert--warning')
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'Phones can’t reach localhost')
  assert.ok(!liveRegion()?.contains(alert ?? null))
  assert.ok(screen.queryByRole('region', { name: 'Pairing address' }) === null)
})

test('a 401 sends the browser to sign in, and the page stays on Loading', async () => {
  render(<DevicesPage />)
  await callTo('/api/v1/me').reply({ error: 'Sign in first.' }, 401)
  await callTo('/api/v1/info').reply(info)
  await callTo('/api/v1/devices').reply(answers['/api/v1/devices'])
  assert.deepEqual(assigned, ['/auth/login'])
  assert.equal(liveRegion()?.textContent, 'Loading your devices')
})

test('useDevicesPage is ready with the user, the pairing address, the devices and when they loaded', async () => {
  const before = Date.now()
  render(<Probe />)
  assert.deepEqual(page?.state, { status: 'loading' })
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await callTo('/api/v1/info').reply({ ...info, publicUrl: 'https://pawlaroid.example.com' })
  await callTo('/api/v1/devices').reply(answers['/api/v1/devices'])
  assert.ok(page?.state.status === 'ready')
  assert.deepEqual(page.state.user, user)
  assert.deepEqual(page.state.address, { origin: 'https://pawlaroid.example.com', from: 'publicUrl', problem: null })
  assert.deepEqual(page.state.devices, [device])
  assert.ok(page.state.loadedAt.getTime() >= before)
})

test('without a publicUrl, the pairing address is the address the page was opened at', async () => {
  render(<Probe />)
  await answerAll()
  assert.ok(page?.state.status === 'ready')
  assert.deepEqual(page.state.address, { origin: 'http://192.168.1.20:7875', from: 'page', problem: null })
})

test('retry does nothing unless the load has failed', async () => {
  render(<Probe />)
  await act(() => { page?.retry() })
  await answerAll()
  await act(() => { page?.retry() })
  assert.equal(calls.length, 3)
  assert.equal(page?.state.status, 'ready')
})

const focusWindow = () => act(() => { window.dispatchEvent(new Event('focus')) })
const newDevice = { ...device, id: 6, name: 'Alex’s iPad', model: 'iPad16,3', createdAt: '2026-11-28T17:50:00.000Z', lastSeenAt: '2026-11-28T17:52:00.000Z' }
const reloadsOf = () => calls.slice(3)
const pillText = () => document.querySelector('.devices-heading .pill')?.textContent

test('when the window regains focus, the page asks for the devices again and nothing else', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  assert.deepEqual(reloadsOf().map((call) => call.path), ['/api/v1/devices'])
  assert.ok(!reloadsOf()[0].signal.aborted)
})

test("a reload's answer replaces the list and the count, and last seen counts from when it came", async () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-28T17:44:00.000Z') })
  render(<DevicesPage />)
  await answerAll()
  assert.ok(screen.getByRole('cell', { name: '4 minutes ago' }))
  mock.timers.tick(10 * 60 * 1000)
  await focusWindow()
  await callTo('/api/v1/devices', 1).reply({ devices: [newDevice, device] })
  assert.equal(pillText(), '2 devices')
  assert.deepEqual(screen.getAllByRole('rowheader').map((cell) => cell.textContent), ['Alex’s iPad', 'Alex’s iPhone'])
  assert.deepEqual(screen.getAllByRole('cell', { name: /ago$/ }).map((cell) => cell.textContent), ['2 minutes ago', '14 minutes ago'])
})

test('a reload does not go back to Loading while it is out', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  assert.ok(screen.getByRole('table', { name: 'Your devices' }))
  assert.equal(liveRegion()?.textContent, '')
})

test('a failed reload keeps the list and says nothing, and the next focus tries again', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  await callTo('/api/v1/devices', 1).reply(busy, 503)
  assert.equal(screen.getByRole('rowheader').textContent, 'Alex’s iPhone')
  assert.equal(pillText(), '1 device')
  assert.ok(document.querySelector('.alert') === null)
  await focusWindow()
  await callTo('/api/v1/devices', 2).fail()
  assert.ok(document.querySelector('.alert') === null)
  await focusWindow()
  await callTo('/api/v1/devices', 3).reply({ devices: [newDevice, device] })
  assert.equal(pillText(), '2 devices')
  assert.equal(reloadsOf().length, 3)
})

test('a 401 on a reload sends the browser to sign in, and the list stays', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  await callTo('/api/v1/devices', 1).reply({ error: 'Sign in first.' }, 401)
  assert.deepEqual(assigned, ['/auth/login'])
  assert.equal(screen.getByRole('rowheader').textContent, 'Alex’s iPhone')
})

test('focus does nothing while the page is loading', async () => {
  render(<DevicesPage />)
  await focusWindow()
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await focusWindow()
  assert.equal(calls.length, 3)
})

test('focus does nothing once the load has failed', async () => {
  await failToLoad()
  await focusWindow()
  assert.equal(calls.length, 3)
})

test('reloadDevices does nothing until the page is ready', async () => {
  render(<Probe />)
  await act(() => { page?.reloadDevices() })
  assert.equal(calls.length, 3)
  await callTo('/api/v1/devices').reply(busy, 503)
  await act(() => { page?.reloadDevices() })
  assert.equal(calls.length, 3)
})

test('once the page has loaded, reloadDevices asks again, and its answer replaces devices and loadedAt', async () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-28T17:44:00.000Z') })
  render(<Probe />)
  await answerAll()
  mock.timers.tick(60_000)
  await act(() => { page?.reloadDevices() })
  await callTo('/api/v1/devices', 1).reply({ devices: [newDevice] })
  assert.ok(page?.state.status === 'ready')
  assert.deepEqual(page.state.devices, [newDevice])
  assert.equal(page.state.loadedAt.toISOString(), '2026-11-28T17:45:00.000Z')
  assert.deepEqual(page.state.user, user)
})

test('a newer reload cancels the one before, and the older answer never overwrites the newer', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  await focusWindow()
  assert.deepEqual(reloadsOf().map((call) => call.signal.aborted), [true, false])
  await callTo('/api/v1/devices', 2).reply({ devices: [newDevice, device] })
  await callTo('/api/v1/devices', 1).reply({ devices: [] })
  assert.equal(pillText(), '2 devices')
  assert.equal(screen.getAllByRole('rowheader').length, 2)
})

test('an older reload that answers before the newer one has, changes nothing', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  await focusWindow()
  await callTo('/api/v1/devices', 1).reply({ devices: [] })
  assert.equal(pillText(), '1 device')
  assert.equal(screen.getByRole('rowheader').textContent, 'Alex’s iPhone')
})

test('unmounting cancels a reload that is out', async () => {
  const { unmount } = render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  await act(() => unmount())
  assert.ok(reloadsOf()[0].signal.aborted)
})

test('focus does nothing once the page has gone', async () => {
  const { unmount } = render(<DevicesPage />)
  await answerAll()
  await act(() => unmount())
  await focusWindow()
  assert.equal(calls.length, 3)
})

const pairButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Pair a device' })
const pairDialog = () => document.querySelector('dialog') ?? assert.fail('The page has no dialog.')
const openPairDialog = async (devices = [device]) => {
  render(<DevicesPage />)
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await callTo('/api/v1/info').reply(info)
  await callTo('/api/v1/devices').reply({ devices })
  await press(pairButton())
}
const closeButton = () => screen.getByRole('button', { name: 'Close' })

test('Pair a device is a primary button with a plus before its text, at the end of the title row', async () => {
  render(<DevicesPage />)
  await answerAll()
  const button = pairButton()
  assert.ok(document.querySelector('.devices-heading')?.lastElementChild === button)
  assert.ok(button.classList.contains('button--primary'))
  assert.equal(button.firstElementChild?.tagName, 'svg')
  const plus = render(<Plus />).container.querySelector('svg')
  assert.equal(button.firstElementChild?.innerHTML, plus?.innerHTML)
  assert.equal(button.textContent, 'Pair a device')
  assert.equal(button.disabled, false)
})

test('Pair a device is not there while loading or once the load has failed', async () => {
  render(<DevicesPage />)
  assert.ok(screen.queryByRole('button', { name: 'Pair a device' }) === null)
  await callTo('/api/v1/devices').reply(busy, 503)
  assert.ok(screen.queryByRole('button', { name: 'Pair a device' }) === null)
  assert.ok(document.querySelector('dialog') === null)
})

for (const [address, problem] of [['http://localhost:7875', 'localhost'], ['http://pawlaroid.example.com', 'plain-http']]) {
  test(`Pair a device is turned off for a ${problem} address, and pressing it opens nothing`, async () => {
    happyWindow.happyDOM.setURL(`${address}/settings/devices`)
    render(<DevicesPage />)
    await answerAll()
    assert.equal(pairButton().disabled, true)
    await press(pairButton())
    assert.equal(pairDialog().open, false)
  })
}

test('the dialog is closed until Pair a device is pressed, and then shows the pairing address and the username', async () => {
  render(<DevicesPage />)
  await answerAll()
  assert.equal(pairDialog().open, false)
  await press(pairButton())
  assert.equal(pairDialog().open, true)
  assert.ok(screen.getByRole('dialog', { name: 'Pair a device' }) === pairDialog())
  assert.equal(pairDialog().querySelectorAll('.step')[2].querySelector('.step-title')?.textContent, 'In the app, confirm “Back up to http://192.168.1.20:7875 as alex?”')
})

test('the dialog quotes the publicUrl when there is one', async () => {
  render(<DevicesPage />)
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await callTo('/api/v1/info').reply({ ...info, publicUrl: 'https://pawlaroid.example.com' })
  await callTo('/api/v1/devices').reply(answers['/api/v1/devices'])
  await press(pairButton())
  assert.ok(pairDialog().textContent?.includes('Back up to https://pawlaroid.example.com as alex?'))
})

test('✕, Escape and a tap outside each close the dialog, and Pair a device opens it again', async () => {
  await openPairDialog()
  await press(closeButton())
  assert.equal(pairDialog().open, false)
  await press(pairButton())
  assert.equal(pairDialog().open, true)
  await act(() => { pairDialog().close() })
  assert.equal(pairDialog().open, false)
  await press(pairButton())
  assert.equal(pairDialog().open, true)
  fireEvent.pointerDown(pairDialog())
  await press(pairDialog())
  assert.equal(pairDialog().open, false)
})

test('the window regaining focus while the dialog is open does not reload the devices', async () => {
  await openPairDialog()
  await focusWindow()
  assert.equal(calls.length, 3)
})

test('the focus reload comes back once the dialog has closed', async () => {
  await openPairDialog()
  await press(closeButton())
  await focusWindow()
  assert.deepEqual(reloadsOf().map((call) => call.path), ['/api/v1/devices'])
})

test('no focus listener is on the window while the dialog is open', async () => {
  const added = mock.method(window, 'addEventListener')
  const removed = mock.method(window, 'removeEventListener')
  const listeners = () => added.mock.calls.filter((call) => call.arguments[0] === 'focus').length - removed.mock.calls.filter((call) => call.arguments[0] === 'focus').length
  render(<DevicesPage />)
  await answerAll()
  assert.equal(listeners(), 1)
  await press(pairButton())
  assert.equal(listeners(), 0)
})

const devicesLoads = () => calls.filter((call) => call.path === '/api/v1/devices')
const tick = (ms: number) => act(() => { mock.timers.tick(ms) })

async function makeCodeLive(devices = [device]) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  await openPairDialog(devices)
  await press(screen.getByRole('button', { name: 'Show QR code' }))
  await callTo('/api/v1/pairing-codes').reply({ id: 'code-1', code: '7KQ2-M9XD-PL4R', expiresAt: new Date(Date.now() + 180_000).toISOString() }, 201)
}

async function signInWithCode(devices = [device]) {
  await makeCodeLive(devices)
  await tick(2000)
  await callTo('/api/v1/pairing-codes/code-1').reply({ status: 'used', device: { id: 6, name: 'Alex’s iPad' } })
}

const closers: Record<string, () => Promise<void>> = {
  'Done': () => press(screen.getByRole('button', { name: 'Done' })),
  '✕': () => press(closeButton()),
  'Escape': () => act(() => { pairDialog().close() }),
  'a tap outside': () => {
    fireEvent.pointerDown(pairDialog())
    return press(pairDialog())
  },
}

for (const [name, close] of Object.entries(closers)) {
  test(`closing with ${name} after a sign-in reloads the devices once: the new device is at the top and the count goes up by one`, async () => {
    await signInWithCode()
    assert.equal(devicesLoads().length, 1)
    assert.equal(pillText(), '1 device')
    await close()
    assert.equal(pairDialog().open, false)
    assert.equal(devicesLoads().length, 2)
    await devicesLoads()[1].reply({ devices: [newDevice, device] })
    assert.deepEqual(screen.getAllByRole('rowheader').map((cell) => cell.textContent), ['Alex’s iPad', 'Alex’s iPhone'])
    assert.equal(pillText(), '2 devices')
    assert.equal(devicesLoads().length, 2)
  })

  test(`closing with ${name} before a sign-in reloads nothing, even with a code live`, async () => {
    await makeCodeLive()
    await close()
    assert.equal(devicesLoads().length, 1)
    await tick(10_000)
    assert.equal(devicesLoads().length, 1)
    assert.equal(pillText(), '1 device')
  })
}

test('the list behind does not change while the dialog shows Signed in', async () => {
  await signInWithCode()
  await focusWindow()
  await tick(10_000)
  assert.equal(devicesLoads().length, 1)
  assert.equal(pillText(), '1 device')
})

test('after a sign-in is closed and the list has reloaded, Pair a device is the same button, still on the page', async () => {
  await signInWithCode()
  const button = pairButton()
  await press(screen.getByRole('button', { name: 'Done' }))
  await devicesLoads()[1].reply({ devices: [newDevice, device] })
  assert.ok(pairButton() === button)
  assert.ok(button.isConnected)
})

test('a reload after a sign-in that fails keeps the list as it was', async () => {
  await signInWithCode()
  await press(screen.getByRole('button', { name: 'Done' }))
  await devicesLoads()[1].fail()
  assert.equal(pillText(), '1 device')
  assert.ok(document.querySelector('.alert') === null)
})

test('the next pairing, closed without a sign-in, reloads nothing after one that did', async () => {
  await signInWithCode()
  await press(screen.getByRole('button', { name: 'Done' }))
  await devicesLoads()[1].reply({ devices: [newDevice, device] })
  await press(pairButton())
  await press(screen.getByRole('button', { name: 'Show QR code' }))
  await callTo('/api/v1/pairing-codes', 1).reply({ id: 'code-2', code: 'AAAA-BBBB-CCCC', expiresAt: new Date(Date.now() + 180_000).toISOString() }, 201)
  await press(closeButton())
  assert.equal(devicesLoads().length, 2)
})

const titleRowButton = () => document.querySelector('.devices-heading .button')
const promptButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Pair a device' })

async function loadWithoutDevices() {
  render(<DevicesPage />)
  await callTo('/api/v1/me').reply(answers['/api/v1/me'])
  await callTo('/api/v1/info').reply(info)
  await callTo('/api/v1/devices').reply({ devices: [] })
}

test('an account with no devices has the prompt in place of the table, naming the user, under the pairing address panel', async () => {
  await loadWithoutDevices()
  assert.ok(screen.queryByRole('table') === null)
  const prompt = screen.getByRole('region', { name: 'No devices yet' })
  assert.ok(prompt.textContent?.includes('to this server as alex.'))
  assert.ok(screen.getByRole('region', { name: 'Pairing address' }).compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING)
  assert.ok(!liveRegion()?.contains(prompt))
})

test('while the prompt shows, the title row has no button, and its count says 0 devices', async () => {
  await loadWithoutDevices()
  assert.ok(titleRowButton() === null)
  assert.equal(screen.getAllByRole('button', { name: 'Pair a device' }).length, 1)
  assert.equal(pillText(), '0 devices')
})

test('the prompt is not there while the account has a device, and the title row has its button back', async () => {
  render(<DevicesPage />)
  await answerAll()
  assert.ok(screen.queryByRole('region', { name: 'No devices yet' }) === null)
  assert.ok(titleRowButton() === pairButton())
})

test('the prompt’s Pair a device opens the dialog, which quotes the address and the username', async () => {
  await loadWithoutDevices()
  assert.equal(pairDialog().open, false)
  await press(promptButton())
  assert.equal(pairDialog().open, true)
  assert.ok(pairDialog().textContent?.includes('Back up to http://192.168.1.20:7875 as alex?'))
})

test('the prompt’s Pair a device is turned off for an address problem, under the warning, and pressing it opens nothing', async () => {
  happyWindow.happyDOM.setURL('http://localhost:7875/settings/devices')
  await loadWithoutDevices()
  assert.equal(promptButton().disabled, true)
  assert.ok(document.querySelector('.alert--warning')?.compareDocumentPosition(promptButton()) === Node.DOCUMENT_POSITION_FOLLOWING)
  await press(promptButton())
  assert.equal(pairDialog().open, false)
})

async function pairFromPrompt() {
  await signInWithCode([])
  await press(screen.getByRole('button', { name: 'Done' }))
  assert.equal(devicesLoads().length, 2)
}

test('when pairing from the prompt fills the list and focus was on the prompt’s button, focus moves to the title row’s Pair a device', async () => {
  await pairFromPrompt()
  const buttonOnPrompt = promptButton()
  buttonOnPrompt.focus()
  await devicesLoads()[1].reply({ devices: [newDevice] })
  assert.ok(!buttonOnPrompt.isConnected)
  assert.ok(screen.queryByRole('region', { name: 'No devices yet' }) === null)
  assert.ok(document.activeElement === titleRowButton())
  assert.ok(titleRowButton() === pairButton())
})

test('when the window regaining focus finds a device while focus is on the prompt’s button, focus moves to the title row’s Pair a device', async () => {
  await loadWithoutDevices()
  promptButton().focus()
  await focusWindow()
  await devicesLoads()[1].reply({ devices: [newDevice] })
  assert.ok(document.activeElement === titleRowButton())
})

test('when the list replaces the prompt, focus that is somewhere else stays where it is', async () => {
  await pairFromPrompt()
  title().focus()
  await devicesLoads()[1].reply({ devices: [newDevice] })
  assert.ok(document.activeElement === title())
})

test('a reload that still finds no devices leaves the prompt and its focus alone', async () => {
  await loadWithoutDevices()
  promptButton().focus()
  await focusWindow()
  await devicesLoads()[1].reply({ devices: [] })
  assert.ok(document.activeElement === promptButton())
})

test('a reload that only adds a device to a list moves no focus', async () => {
  render(<DevicesPage />)
  await answerAll()
  await focusWindow()
  await devicesLoads()[1].reply({ devices: [newDevice, device] })
  assert.ok(document.activeElement === document.body)
})

const firstLoads: Record<string, () => Promise<void>> = {
  'with a device': async () => {
    render(<DevicesPage />)
    await answerAll()
  },
  'with no devices': loadWithoutDevices,
}

for (const [name, load] of Object.entries(firstLoads)) {
  test(`the first load ${name} moves no focus`, async () => {
    await load()
    assert.ok(document.activeElement === document.body)
  })
}

test('after a failed load, Try again leaves focus on the title once the page has loaded', async () => {
  await failToLoad()
  await press(tryAgain())
  await answerAll(1)
  assert.ok(titleRowButton() !== null)
  assert.ok(document.activeElement === title())
})
