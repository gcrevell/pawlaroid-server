import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { ApiError, getDevices, getInfo, getMe } from '../web/api/client.ts'

const user = { id: 1, username: 'alex', isAdmin: true, createdAt: '2026-11-02T09:20:00.000Z' }
const info = { version: 'dev', setupNeeded: false, publicUrl: null }
const device = { id: 4, name: 'Alex’s iPhone', model: 'iPhone17,1', createdAt: '2026-11-02T09:20:00.000Z', lastSeenAt: '2026-11-28T17:40:00.000Z', archivedAt: null, current: false }
const older = { ...device, id: 3, lastSeenAt: '2026-11-01T17:40:00.000Z' }
const unreachable = "Couldn't reach Pupload. Check your connection and try again."
const problem = 'Pupload had a problem. Try again.'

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

test('a failure without an error in its body says Pupload had a problem', async () => {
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

test('a success whose body is not a JSON object says Pupload had a problem', async () => {
  for (const respond of [() => new Response('not JSON'), () => Response.json(null)]) {
    answer(respond)
    const err = await rejection(getMe())
    assert.ok(err instanceof ApiError)
    assert.equal(err.message, problem)
    mock.restoreAll()
  }
})

test('a fetch that rejects says Pupload could not be reached', async () => {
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
