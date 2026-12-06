import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, render } from '@testing-library/preact'
import { usePolling } from '../web/devices/use-polling.ts'

interface Call {
  signal: AbortSignal
  resolve: () => void
  reject: () => void
}

interface PollerProps {
  check: (signal: AbortSignal) => Promise<void>
  everyMs?: number
  active?: boolean
}

let visibility = 'visible'

beforeEach(() => {
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  mock.timers.enable({ apis: ['setTimeout'] })
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
  Reflect.deleteProperty(document, 'visibilityState')
})

function Poller({ check, everyMs = 2000, active = true }: PollerProps) {
  usePolling(check, everyMs, active)
  return null
}

function renderPoller(first: PollerProps) {
  let props = first
  const view = render(<Poller {...props} />)
  return {
    rerender(next: Partial<PollerProps>) {
      props = { ...props, ...next }
      view.rerender(<Poller {...props} />)
    },
    unmount: () => act(() => view.unmount()),
  }
}

function pendingChecks() {
  const calls: Call[] = []
  const check = (signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    calls.push({ signal, resolve, reject: () => reject(new Error('down')) })
  })
  return { calls, check }
}

async function tick(ms: number) {
  await act(() => { mock.timers.tick(ms) })
}

async function settle(call: Call) {
  await act(() => { call.resolve(); return Promise.resolve() })
}

async function fail(call: Call) {
  await act(() => { call.reject(); return Promise.resolve() })
}

async function setVisibility(state: 'visible' | 'hidden') {
  visibility = state
  await act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

test('usePolling makes no check before everyMs has passed, and one at everyMs', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  assert.equal(calls.length, 0)
  await tick(1999)
  assert.equal(calls.length, 0)
  await tick(1)
  assert.equal(calls.length, 1)
})

test('usePolling checks every everyMs once the last check has finished', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check, everyMs: 500 })
  await tick(500)
  assert.equal(calls.length, 1)
  await settle(calls[0])
  await tick(499)
  assert.equal(calls.length, 1)
  await tick(1)
  assert.equal(calls.length, 2)
  await settle(calls[1])
  await tick(500)
  assert.equal(calls.length, 3)
})

test('usePolling never overlaps a slow check', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(2000)
  await tick(60_000)
  assert.equal(calls.length, 1)
  await settle(calls[0])
  await tick(1999)
  assert.equal(calls.length, 1)
  await tick(1)
  assert.equal(calls.length, 2)
})

test('usePolling makes no checks while active is false, and starts when it turns true', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check, active: false })
  await tick(60_000)
  assert.equal(calls.length, 0)
  poller.rerender({ active: true })
  await tick(1999)
  assert.equal(calls.length, 0)
  await tick(1)
  assert.equal(calls.length, 1)
})

test('usePolling starts its wait again when everyMs changes', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  await tick(1500)
  poller.rerender({ everyMs: 1000 })
  await tick(999)
  assert.equal(calls.length, 0)
  await tick(1)
  assert.equal(calls.length, 1)
})

test('usePolling carries on every everyMs after a check that fails', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(2000)
  await fail(calls[0])
  await tick(1999)
  assert.equal(calls.length, 1)
  await tick(1)
  assert.equal(calls.length, 2)
  await fail(calls[1])
  await tick(2000)
  assert.equal(calls.length, 3)
})

test('usePolling starts no check while the tab is hidden, and checks at once when it is shown', async () => {
  visibility = 'hidden'
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(60_000)
  assert.equal(calls.length, 0)
  await setVisibility('visible')
  assert.equal(calls.length, 1)
  await settle(calls[0])
  await tick(2000)
  assert.equal(calls.length, 2)
})

test('usePolling drops the check it was waiting to make when the tab is hidden', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(1500)
  await setVisibility('hidden')
  await tick(60_000)
  assert.equal(calls.length, 0)
  await setVisibility('visible')
  assert.equal(calls.length, 1)
})

test('usePolling starts no second check when the tab is shown while one is in flight', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(2000)
  await setVisibility('hidden')
  await setVisibility('visible')
  assert.equal(calls.length, 1)
  await settle(calls[0])
  await tick(1999)
  assert.equal(calls.length, 1)
  await tick(1)
  assert.equal(calls.length, 2)
})

test('usePolling keeps the check it is waiting to make when told the tab is visible', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(1500)
  await setVisibility('visible')
  assert.equal(calls.length, 0)
  await tick(500)
  assert.equal(calls.length, 1)
})

test('usePolling schedules nothing when a check settles while the tab is hidden', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(2000)
  await setVisibility('hidden')
  await settle(calls[0])
  await tick(600_000)
  assert.equal(calls.length, 1)
  await setVisibility('visible')
  assert.equal(calls.length, 2)
})

test('usePolling gives each check a signal of its own', async () => {
  const { calls, check } = pendingChecks()
  renderPoller({ check })
  await tick(2000)
  await settle(calls[0])
  await tick(2000)
  assert.ok(calls[0].signal !== calls[1].signal)
  assert.equal(calls[0].signal.aborted, false)
})

test('usePolling aborts the check in flight when active turns false, and runs nothing after it settles', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  await tick(2000)
  assert.equal(calls[0].signal.aborted, false)
  poller.rerender({ active: false })
  assert.equal(calls[0].signal.aborted, true)
  await settle(calls[0])
  await tick(600_000)
  assert.equal(calls.length, 1)
})

test('usePolling aborts the check in flight when it unmounts, and runs nothing after it settles', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  await tick(2000)
  assert.equal(calls[0].signal.aborted, false)
  await poller.unmount()
  assert.equal(calls[0].signal.aborted, true)
  await settle(calls[0])
  await tick(600_000)
  assert.equal(calls.length, 1)
})

test('usePolling drops the check it was waiting to make when active turns false', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  await tick(1500)
  poller.rerender({ active: false })
  await tick(600_000)
  assert.equal(calls.length, 0)
})

test('usePolling drops the check it was waiting to make when it unmounts', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  await tick(1500)
  await poller.unmount()
  await tick(600_000)
  assert.equal(calls.length, 0)
})

test('usePolling stops listening for the tab being shown once active turns false', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  poller.rerender({ active: false })
  await setVisibility('hidden')
  await setVisibility('visible')
  assert.equal(calls.length, 0)
})

test('usePolling keeps one chain of checks when active turns off and on while the old check is pending', async () => {
  const { calls, check } = pendingChecks()
  const poller = renderPoller({ check })
  await tick(2000)
  poller.rerender({ active: false })
  poller.rerender({ active: true })
  await tick(2000)
  assert.equal(calls.length, 2)
  await settle(calls[0])
  await settle(calls[1])
  await tick(2000)
  assert.equal(calls.length, 3)
  await settle(calls[2])
  await tick(2000)
  assert.equal(calls.length, 4)
})

test('usePolling takes a new check function without restarting the wait, and the next check calls the newest', async () => {
  const first = pendingChecks()
  const second = pendingChecks()
  const poller = renderPoller({ check: first.check })
  await tick(1500)
  poller.rerender({ check: second.check })
  await tick(499)
  assert.equal(second.calls.length, 0)
  await tick(1)
  assert.equal(first.calls.length, 0)
  assert.equal(second.calls.length, 1)
})

test('usePolling takes a new check function without aborting the check in flight', async () => {
  const first = pendingChecks()
  const second = pendingChecks()
  const poller = renderPoller({ check: first.check })
  await tick(2000)
  poller.rerender({ check: second.check })
  assert.equal(first.calls[0].signal.aborted, false)
  await settle(first.calls[0])
  await tick(2000)
  assert.equal(first.calls.length, 1)
  assert.equal(second.calls.length, 1)
})
