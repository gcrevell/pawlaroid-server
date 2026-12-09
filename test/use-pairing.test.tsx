import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, render } from '@testing-library/preact'
import { usePairing } from '../web/devices/use-pairing.ts'

interface Call {
  path: string
  method: string
  signal: AbortSignal
  reply: (body: unknown, status?: number) => Promise<void>
  fail: () => Promise<void>
}

const code = { id: 'code-1', code: '7KQ2-M9XD-PL4R', expiresAt: '2026-11-28T18:03:00.000Z' }
const device = { id: 5, name: 'Alex’s iPhone' }
const pending = { status: 'pending', device: null }
const used = { status: 'used', device }
const ranOut = { status: 'expired', device: null }
const threeMinutes = 180_000

let now: number
let calls: Call[]
let pairing: ReturnType<typeof usePairing>

beforeEach(() => {
  now = 1_000_000
  calls = []
  mock.method(Date, 'now', () => now)
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const settle = (finish: () => void) => act(async () => {
      finish()
      await new Promise((done) => setImmediate(done))
    })
    calls.push({
      path,
      method: init.method ?? 'GET',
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

function Pairing() {
  pairing = usePairing()
  return null
}

const checks = () => calls.filter((call) => call.method === 'GET')
const tick = (ms: number) => act(() => { mock.timers.tick(ms) })
const press = (button: 'makeCode' | 'reset') => act(() => { pairing[button]() })

async function goLive(id = code.id) {
  await press('makeCode')
  await calls.at(-1)!.reply({ ...code, id }, 201)
}

async function reachZero() {
  now += threeMinutes
  await tick(1000)
}

test('usePairing starts at Start, with no time left and no request', () => {
  render(<Pairing />)
  assert.deepEqual(pairing.state, { step: 'start' })
  assert.equal(pairing.secondsLeft, null)
  assert.equal(calls.length, 0)
})

test('makeCode goes to Making a code and POSTs once, and the code arriving goes to Live with its time left', async () => {
  render(<Pairing />)
  await press('makeCode')
  assert.deepEqual(pairing.state, { step: 'making' })
  assert.deepEqual(calls.map((call) => [call.method, call.path]), [['POST', '/api/v1/pairing-codes']])
  await calls[0].reply(code, 201)
  assert.deepEqual(pairing.state, { step: 'live', code, deadline: now + threeMinutes })
  assert.equal(pairing.secondsLeft, 180)
})

test('a failed POST goes to Failed with the message, and makeCode tries again', async () => {
  render(<Pairing />)
  await press('makeCode')
  await calls[0].reply({ error: 'The server is busy.' }, 503)
  assert.deepEqual(pairing.state, { step: 'failed', error: 'The server is busy.' })
  await press('makeCode')
  assert.deepEqual(pairing.state, { step: 'making' })
  await calls[1].fail()
  assert.deepEqual(pairing.state, { step: 'failed', error: "Couldn't reach Pawlaroid. Check your connection and try again." })
})

test('makeCode does nothing while the code is being made, live or signed in', async () => {
  render(<Pairing />)
  await press('makeCode')
  await press('makeCode')
  await calls[0].reply(code, 201)
  await press('makeCode')
  await tick(2000)
  await checks()[0].reply(used)
  await press('makeCode')
  assert.deepEqual(calls.map((call) => call.method), ['POST', 'GET'])
})

test('secondsLeft counts down while Live, and is null in every other state', async () => {
  render(<Pairing />)
  assert.equal(pairing.secondsLeft, null)
  await press('makeCode')
  assert.equal(pairing.secondsLeft, null)
  await calls[0].reply(code, 201)
  now += 1000
  await tick(1000)
  assert.equal(pairing.secondsLeft, 179)
  await press('reset')
  assert.equal(pairing.secondsLeft, null)
})

test('while Live it checks the code every 2 seconds, once the last check has answered', async () => {
  render(<Pairing />)
  await goLive()
  await tick(1999)
  assert.equal(checks().length, 0)
  await tick(1)
  assert.deepEqual(checks().map((call) => call.path), ['/api/v1/pairing-codes/code-1'])
  await tick(10_000)
  assert.equal(checks().length, 1)
  await checks()[0].reply(pending)
  await tick(1999)
  assert.equal(checks().length, 1)
  await tick(1)
  assert.equal(checks().length, 2)
})

test('pending changes nothing', async () => {
  render(<Pairing />)
  await goLive()
  const before = pairing.state
  await tick(2000)
  await checks()[0].reply(pending)
  assert.ok(pairing.state === before)
})

test('used goes to Signed in with the device, and polling and the countdown stop', async () => {
  render(<Pairing />)
  await goLive()
  await tick(2000)
  await checks()[0].reply(used)
  assert.deepEqual(pairing.state, { step: 'signed-in', device })
  assert.equal(pairing.secondsLeft, null)
  now += 600_000
  await tick(600_000)
  assert.equal(checks().length, 1)
  assert.deepEqual(pairing.state, { step: 'signed-in', device })
})

test('expired goes to Expired with the code, and stops checking', async () => {
  render(<Pairing />)
  await goLive()
  await tick(2000)
  await checks()[0].reply(ranOut)
  assert.deepEqual(pairing.state, { step: 'expired', code })
  assert.equal(pairing.secondsLeft, null)
  await tick(600_000)
  assert.equal(checks().length, 1)
})

test('a failed check changes nothing, and the next one is made 2 seconds later', async () => {
  render(<Pairing />)
  await goLive()
  const before = pairing.state
  await tick(2000)
  await checks()[0].fail()
  assert.ok(pairing.state === before)
  await tick(2000)
  await checks()[1].reply({ error: 'Broken.' }, 500)
  assert.ok(pairing.state === before)
  await tick(2000)
  assert.equal(checks().length, 3)
  await checks()[2].reply(used)
  assert.deepEqual(pairing.state, { step: 'signed-in', device })
})

test('at 0 it checks once more at once, and used wins', async () => {
  render(<Pairing />)
  await goLive()
  await reachZero()
  assert.equal(pairing.secondsLeft, 0)
  assert.equal(checks().length, 1)
  assert.deepEqual(pairing.state.step, 'live')
  await tick(999)
  assert.equal(checks().length, 1)
  await checks()[0].reply(used)
  assert.deepEqual(pairing.state, { step: 'signed-in', device })
})

for (const [name, answer] of [['pending', pending], ['expired', ranOut], ['a failed check', null]] as const) {
  test(`at 0 ${name} goes to Expired`, async () => {
    render(<Pairing />)
    await goLive()
    await reachZero()
    await (answer === null ? checks()[0].fail() : checks()[0].reply(answer))
    assert.deepEqual(pairing.state, { step: 'expired', code })
    await tick(600_000)
    assert.equal(checks().length, 1)
  })
}

test('a check in flight is aborted when the code expires, and its late answer changes nothing, even after New code', async () => {
  render(<Pairing />)
  await goLive()
  await tick(2000)
  const [slow] = checks()
  await reachZero()
  assert.ok(!slow.signal.aborted)
  await checks()[1].reply(ranOut)
  assert.ok(slow.signal.aborted)
  await slow.reply(used)
  assert.deepEqual(pairing.state, { step: 'expired', code })
  await press('makeCode')
  assert.deepEqual(pairing.state, { step: 'making' })
  const second = { ...code, id: 'code-2' }
  await calls.at(-1)!.reply(second, 201)
  assert.deepEqual(pairing.state, { step: 'live', code: second, deadline: now + threeMinutes })
})

test('reset or unmounting aborts the check made at 0', async () => {
  for (const leave of ['reset', 'unmount'] as const) {
    const view = render(<Pairing />)
    await goLive()
    await reachZero()
    const atZero = checks().at(-1)!
    await (leave === 'reset' ? press('reset') : act(() => view.unmount()))
    assert.ok(atZero.signal.aborted)
    if (leave === 'reset') await act(() => view.unmount())
    calls = []
  }
})

test('a second makeCode before the first answers aborts the first request, and its late answer changes nothing', async () => {
  render(<Pairing />)
  const makeCode = () => pairing.makeCode()
  await act(() => { makeCode(); makeCode() })
  const [first, second] = calls
  assert.ok(first.signal.aborted)
  assert.ok(!second.signal.aborted)
  await first.reply({ ...code, id: 'old' }, 201)
  assert.deepEqual(pairing.state, { step: 'making' })
  await second.reply(code, 201)
  assert.equal(pairing.state.step === 'live' && pairing.state.code.id, 'code-1')
})

test('reset goes to Start and aborts the code being made, and its late answer changes nothing, even after Show QR code again', async () => {
  render(<Pairing />)
  await press('makeCode')
  await press('reset')
  assert.deepEqual(pairing.state, { step: 'start' })
  assert.ok(calls[0].signal.aborted)
  await calls[0].reply({ ...code, id: 'old' }, 201)
  assert.deepEqual(pairing.state, { step: 'start' })
  await press('makeCode')
  await calls[0].reply({ ...code, id: 'old' }, 201)
  assert.deepEqual(pairing.state, { step: 'making' })
  await calls[1].reply(code, 201)
  assert.equal(pairing.state.step === 'live' && pairing.state.code.id, 'code-1')
})

test('reset from Live goes to Start, aborts the check in flight, and tells the server nothing', async () => {
  render(<Pairing />)
  await goLive()
  await tick(2000)
  const sent = calls.length
  await press('reset')
  assert.deepEqual(pairing.state, { step: 'start' })
  assert.ok(checks()[0].signal.aborted)
  await checks()[0].reply(used)
  assert.deepEqual(pairing.state, { step: 'start' })
  now += 600_000
  await tick(600_000)
  assert.equal(calls.length, sent)
  assert.deepEqual(calls.map((call) => call.method), ['POST', 'GET'])
})

test('unmounting aborts the code being made and the check in flight, and starts nothing after', async () => {
  const view = render(<Pairing />)
  await press('makeCode')
  await act(() => view.unmount())
  assert.ok(calls[0].signal.aborted)
  await calls[0].reply(code, 201)
  assert.equal(calls.length, 1)

  const live = render(<Pairing />)
  await goLive()
  await tick(2000)
  await act(() => live.unmount())
  assert.ok(checks()[0].signal.aborted)
  await tick(600_000)
  assert.equal(checks().length, 1)
})
