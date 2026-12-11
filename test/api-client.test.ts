import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { ApiError, createPairingCode, getDevices, getInfo, getMe, getPairingCode } from '../web/api/client.ts'

const user = { id: 1, username: 'alex', isAdmin: true, isOwner: true, createdAt: '2026-11-02T09:20:00.000Z' }
const info = { version: 'dev', setupNeeded: false, publicUrl: null }
const device = { id: 4, name: 'Alex’s iPhone', model: 'iPhone17,1', createdAt: '2026-11-02T09:20:00.000Z', lastSeenAt: '2026-11-28T17:40:00.000Z', archivedAt: null, current: false }
const older = { ...device, id: 3, lastSeenAt: '2026-11-01T17:40:00.000Z' }
const pairingCode = { id: '3b9f6c2e-8d41-4a7e-9c1f-2e5d7a0b6f84', code: '7KQ2-M9XD-PL4R', expiresAt: '2026-11-28T18:03:00.000Z' }
const answeredAt = 'Sun, 28 Nov 2026 18:00:00 GMT'
const threeMinutes = 3 * 60 * 1000
const unreachable = "Couldn't reach Pawlaroid. Check your connection and try again."
const problem = 'Pawlaroid had a problem. Try again.'

let assigned: string[]
let requests: { path: string; init: RequestInit | undefined }[]

beforeEach(() => {
  assigned = []
  requests = []
  Object.defineProperty(globalThis, 'location', { value: { assign: (url: string) => assigned.push(url) }, configurable: true })
})

afterEach(() => {
  mock.restoreAll()
  Reflect.deleteProperty(globalThis, 'location')
})

function answer(respond: (signal: AbortSignal | null | undefined) => Response | Promise<Response>): void {
  mock.method(globalThis, 'fetch', (path: string, init?: RequestInit) => {
    requests.push({ path, init })
    return Promise.resolve(respond(init?.signal))
  })
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (err) {
    return err
  }
  throw new Error('The call resolved, and it should have rejected.')
}

test('each call is a plain GET of its own path, with its signal passed on', async () => {
  answer(() => Response.json({ user, devices: [] }))
  const signal = new AbortController().signal
  await getMe(signal)
  await getInfo(signal)
  await getDevices(signal)
  assert.deepEqual(requests, [
    { path: '/api/v1/me', init: { signal } },
    { path: '/api/v1/info', init: { signal } },
    { path: '/api/v1/devices', init: { signal } },
  ])
})

test('getMe returns the user, getInfo the info, and getDevices the devices in the server’s order', async () => {
  answer(() => Response.json({ user }))
  assert.deepEqual(await getMe(), user)
  answer(() => Response.json(info))
  assert.deepEqual(await getInfo(), info)
  answer(() => Response.json({ devices: [device, older] }))
  assert.deepEqual(await getDevices(), [device, older])
})

test('a 401 sends the browser to sign in and leaves the call pending', async () => {
  answer(() => Response.json({ error: 'Sign in first.' }, { status: 401 }))
  const outcome = await Promise.race([
    getDevices().then(() => 'settled', () => 'settled'),
    new Promise((resolve) => setImmediate(() => resolve('pending'))),
  ])
  assert.equal(outcome, 'pending')
  assert.deepEqual(assigned, ['/auth/login'])
})

test('another failure is an ApiError with the body’s error', async () => {
  answer(() => Response.json({ error: 'Only an admin can do that.' }, { status: 403 }))
  const err = await rejection(getMe())
  assert.ok(err instanceof ApiError)
  assert.equal(err.message, 'Only an admin can do that.')
  assert.deepEqual(assigned, [])
})

test('a failure without an error in its body says Pawlaroid had a problem', async () => {
  const responses = [
    () => Response.json({}, { status: 500 }),
    () => Response.json({ error: 7 }, { status: 500 }),
    () => new Response('<h1>Bad gateway</h1>', { status: 502 }),
  ]
  for (const respond of responses) {
    answer(respond)
    const err = await rejection(getInfo())
    assert.ok(err instanceof ApiError)
    assert.equal(err.message, problem)
    mock.restoreAll()
  }
})

test('a success whose body is not a JSON object says Pawlaroid had a problem', async () => {
  for (const respond of [() => new Response('not JSON'), () => Response.json(null)]) {
    answer(respond)
    const err = await rejection(getMe())
    assert.ok(err instanceof ApiError)
    assert.equal(err.message, problem)
    mock.restoreAll()
  }
})

test('a fetch that rejects says Pawlaroid could not be reached', async () => {
  mock.method(globalThis, 'fetch', () => Promise.reject(new TypeError('fetch failed')))
  const err = await rejection(getMe())
  assert.ok(err instanceof ApiError)
  assert.equal(err.message, unreachable)
})

test('an aborted call rejects with the AbortError fetch gave, not an ApiError', async () => {
  mock.method(globalThis, 'fetch', (_path: string, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as DOMException))
  }))
  const controller = new AbortController()
  const call = rejection(getDevices(controller.signal))
  controller.abort()
  const err = await call
  assert.ok(err instanceof DOMException)
  assert.equal(err.name, 'AbortError')
  assert.equal(err, controller.signal.reason)
  assert.deepEqual(assigned, [])
})

test('a call aborted while its body is read rejects with the AbortError too', async () => {
  answer((signal) => new Response(new ReadableStream({
    start(stream) {
      signal?.addEventListener('abort', () => stream.error(signal.reason))
    },
  })))
  const controller = new AbortController()
  const call = rejection(getDevices(controller.signal))
  await new Promise((resolve) => setImmediate(resolve))
  controller.abort()
  const err = await call
  assert.ok(err instanceof DOMException)
  assert.equal(err.name, 'AbortError')
  assert.equal(err, controller.signal.reason)
})

function pageClock(offsetMs: number): void {
  mock.method(Date, 'now', () => Date.parse(answeredAt) + offsetMs)
}

test('createPairingCode is a POST of /api/v1/pairing-codes with no body, and its signal passed on', async () => {
  answer(() => Response.json(pairingCode, { status: 201 }))
  const signal = new AbortController().signal
  await createPairingCode(signal)
  assert.deepEqual(requests, [{ path: '/api/v1/pairing-codes', init: { method: 'POST', signal } }])
})

test('createPairingCode returns the code the server made', async () => {
  answer(() => Response.json(pairingCode, { status: 201, headers: { Date: answeredAt } }))
  assert.deepEqual((await createPairingCode()).code, pairingCode)
})

test('the deadline is the code’s 3 minutes from now, whatever the page’s clock says', async () => {
  for (const offset of [0, 60 * 1000, -60 * 1000, 24 * 60 * 60 * 1000]) {
    answer(() => Response.json(pairingCode, { status: 201, headers: { Date: answeredAt } }))
    pageClock(offset)
    assert.equal((await createPairingCode()).deadline, Date.now() + threeMinutes)
    mock.restoreAll()
  }
})

test('the deadline counts the time the code has already used before the server answered', async () => {
  answer(() => Response.json(pairingCode, { status: 201, headers: { Date: 'Sun, 28 Nov 2026 18:00:10 GMT' } }))
  pageClock(60 * 1000)
  assert.equal((await createPairingCode()).deadline, Date.now() + threeMinutes - 10 * 1000)
})

test('with no Date header, or one that does not parse, the deadline counts 3 minutes from when the answer arrived', async () => {
  for (const headers of [undefined, { Date: 'soon' }]) {
    answer(() => Response.json(pairingCode, { status: 201, headers }))
    pageClock(60 * 1000)
    assert.equal((await createPairingCode()).deadline, Date.now() + threeMinutes)
    mock.restoreAll()
  }
})

test('a Date header that gives more than 3 minutes left, or none, counts 3 minutes from when the answer arrived', async () => {
  const cases: [typeof pairingCode, string][] = [
    [pairingCode, 'Sat, 27 Nov 2026 18:00:00 GMT'],
    [{ ...pairingCode, expiresAt: '2026-11-28T18:03:00.400Z' }, answeredAt],
    [pairingCode, 'Sun, 28 Nov 2026 18:03:00 GMT'],
    [pairingCode, 'Sun, 28 Nov 2026 18:05:00 GMT'],
  ]
  for (const [code, date] of cases) {
    answer(() => Response.json(code, { status: 201, headers: { Date: date } }))
    pageClock(60 * 1000)
    assert.equal((await createPairingCode()).deadline, Date.now() + threeMinutes)
    mock.restoreAll()
  }
})

test('the deadline counts from when the answer arrived, not from when it was asked for', async () => {
  let now = Date.parse(answeredAt)
  mock.method(Date, 'now', () => now)
  answer(() => {
    now += 5000
    return Response.json(pairingCode, { status: 201, headers: { Date: answeredAt } })
  })
  assert.equal((await createPairingCode()).deadline, Date.parse(answeredAt) + 5000 + threeMinutes)
})

test('getPairingCode is a plain GET of the code’s own path, with its signal passed on', async () => {
  answer(() => Response.json({ status: 'pending', device: null }))
  const signal = new AbortController().signal
  await getPairingCode(pairingCode.id, signal)
  await getPairingCode('a/b?c', signal)
  assert.deepEqual(requests, [
    { path: `/api/v1/pairing-codes/${pairingCode.id}`, init: { signal } },
    { path: '/api/v1/pairing-codes/a%2Fb%3Fc', init: { signal } },
  ])
})

test('getPairingCode returns each status as the server sent it', async () => {
  const statuses = [
    { status: 'pending', device: null },
    { status: 'used', device: { id: 5, name: 'Alex’s iPhone' } },
    { status: 'used', device: null },
    { status: 'expired', device: null },
  ]
  for (const status of statuses) {
    answer(() => Response.json(status))
    assert.deepEqual(await getPairingCode(pairingCode.id), status)
    mock.restoreAll()
  }
})

test('a 401 on a pairing-code call sends the browser to sign in and leaves the call pending', async () => {
  answer(() => Response.json({ error: 'Sign in first.' }, { status: 401 }))
  const outcome = await Promise.race([
    createPairingCode().then(() => 'settled', () => 'settled'),
    getPairingCode(pairingCode.id).then(() => 'settled', () => 'settled'),
    new Promise((resolve) => setImmediate(() => resolve('pending'))),
  ])
  assert.equal(outcome, 'pending')
  assert.deepEqual(assigned, ['/auth/login', '/auth/login'])
})

test('another failure on a pairing-code call is an ApiError with the body’s error, or says Pawlaroid had a problem', async () => {
  answer(() => Response.json({ error: 'Too many tries.' }, { status: 429 }))
  const limited = await rejection(createPairingCode())
  assert.ok(limited instanceof ApiError)
  assert.equal(limited.message, 'Too many tries.')
  answer(() => new Response('<h1>Bad gateway</h1>', { status: 502 }))
  const broken = await rejection(getPairingCode(pairingCode.id))
  assert.ok(broken instanceof ApiError)
  assert.equal(broken.message, problem)
  mock.method(globalThis, 'fetch', () => Promise.reject(new TypeError('fetch failed')))
  const unreached = await rejection(createPairingCode())
  assert.ok(unreached instanceof ApiError)
  assert.equal(unreached.message, unreachable)
})

test('an aborted pairing-code call rejects with the AbortError fetch gave, not an ApiError', async () => {
  mock.method(globalThis, 'fetch', (_path: string, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as DOMException))
  }))
  for (const call of [createPairingCode, (signal: AbortSignal) => getPairingCode(pairingCode.id, signal)]) {
    const controller = new AbortController()
    const pending = rejection(call(controller.signal))
    controller.abort()
    const err = await pending
    assert.ok(err instanceof DOMException)
    assert.equal(err.name, 'AbortError')
    assert.equal(err, controller.signal.reason)
  }
  assert.deepEqual(assigned, [])
})
