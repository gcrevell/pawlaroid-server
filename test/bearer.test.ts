import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { signedIn, signedInDevice } from '../server/api/api-request.ts'
import type { Route } from '../server/api/route.ts'
import { v1Routes } from '../server/api/v1/routes.ts'
import { createSession, sessionLifetime } from '../server/sessions/sessions.ts'
import { webDir } from '../server/web-files.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const minute = 60 * 1000
const hour = 60 * minute
const cleared = 'pawlaroid_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
const deviceIdRoute: Route = { method: 'GET', path: '/test/device-id', handle: (request) => ({ body: { deviceId: signedIn(request).deviceId } }) }
const deviceOnlyRoute: Route = { method: 'GET', path: '/api/test/device-only', auth: 'device', handle: (request) => ({ body: { deviceId: signedInDevice(request).deviceId } }) }

const deviceUploadRoutes: Route[] = ['POST', 'PUT'].map((method) => ({ method, path: '/api/test/device-upload', auth: 'device', handle: () => ({ status: 204 }) }))

async function withApp(run: (app: StartedApp, bearerToken: string, cookieToken: string, clock: { t: number }) => Promise<void>): Promise<void> {
  const clock = { t: 0 }
  const app = await startApp({ routes: [...v1Routes, deviceIdRoute, deviceOnlyRoute, ...deviceUploadRoutes], webDir, now: () => clock.t })
  try {
    await createAccount(app)
    const { id } = app.db.prepare(`SELECT id FROM users WHERE username = 'alex'`).get() as { id: number }
    await run(app, createSession(app.db, id, 0), sessionToken(await signIn(app)), clock)
  } finally {
    await app.close()
  }
}

function get(app: StartedApp, path: string, headers: Record<string, string>): Promise<Response> {
  return fetch(`${app.base}${path}`, { redirect: 'manual', headers })
}

function sessionCount(app: StartedApp): number {
  return (app.db.prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number }).n
}

test('a bearer token is accepted without a cookie and sets none', () => withApp(async (app, bearer) => {
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
}))

test('the Bearer scheme matches without regard to case', () => withApp(async (app, bearer) => {
  assert.equal((await get(app, '/api/v1/me', { Authorization: `bEaReR ${bearer}` })).status, 200)
}))

test('any run of spaces or tabs can separate Bearer from the token', () => withApp(async (app, bearer) => {
  for (const authorization of [`Bearer   ${bearer}`, `Bearer\t${bearer}`]) {
    assert.equal((await get(app, '/api/v1/me', { Authorization: authorization })).status, 200, JSON.stringify(authorization))
  }
}))

test('the header wins over a valid cookie, and a bad token gets 401 with no Set-Cookie', () => withApp(async (app, _bearer, cookie) => {
  const res = await get(app, '/api/v1/me', { Authorization: 'Bearer not-a-session', Cookie: `pawlaroid_session=${cookie}` })
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), { error: 'Sign in first.' })
  assert.deepEqual(res.headers.getSetCookie(), [])
}))

test('the header wins over a cookie that is not valid', () => withApp(async (app, bearer) => {
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}`, Cookie: 'pawlaroid_session=not-a-session' })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
}))

test('a scheme other than Bearer, or a malformed header, gets 401 even with a valid cookie', () => withApp(async (app, bearer, cookie) => {
  for (const authorization of [`Basic ${bearer}`, bearer, 'Bearer', `Bearer ${bearer} extra`, '']) {
    const res = await get(app, '/api/v1/me', { Authorization: authorization, Cookie: `pawlaroid_session=${cookie}` })
    assert.equal(res.status, 401, authorization)
    assert.deepEqual(res.headers.getSetCookie(), [])
  }
}))

test('an expired bearer token gets 401 with no Set-Cookie, and its session is deleted', () => withApp(async (app, bearer, _cookie, clock) => {
  clock.t = sessionLifetime + 1
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 401)
  assert.deepEqual(res.headers.getSetCookie(), [])
  assert.equal(sessionCount(app), 1)
}))

test('a bearer token used again within the hour leaves last_used_at alone and sends no cookie', () => withApp(async (app, bearer, _cookie, clock) => {
  clock.t = 59 * minute
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
  assert.deepEqual(app.db.prepare('SELECT last_used_at FROM sessions ORDER BY id').all().map((row) => row.last_used_at), [0, 0])
}))

test('a bearer token used after the hour updates last_used_at and sends no cookie', () => withApp(async (app, bearer, _cookie, clock) => {
  clock.t = hour + 1
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
  assert.deepEqual(app.db.prepare('SELECT last_used_at FROM sessions ORDER BY id').all().map((row) => row.last_used_at), [hour + 1, 0])
}))

test('signing out by token deletes its session and leaves the cookie alone, even when one is sent', () => withApp(async (app, bearer, cookie) => {
  const res = await fetch(`${app.base}/api/v1/sessions/current`, { method: 'DELETE', headers: { Authorization: `Bearer ${bearer}`, Cookie: `pawlaroid_session=${cookie}` } })
  assert.equal(res.status, 204)
  assert.deepEqual(res.headers.getSetCookie(), [])
  assert.equal(sessionCount(app), 1)
  assert.equal((await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })).status, 401)
  assert.equal((await get(app, '/api/v1/me', { Cookie: `pawlaroid_session=${cookie}` })).status, 200)
}))

test('signing out with a cookie still clears it', () => withApp(async (app, _bearer, cookie) => {
  const res = await fetch(`${app.base}/api/v1/sessions/current`, { method: 'DELETE', headers: { Cookie: `pawlaroid_session=${cookie}` } })
  assert.equal(res.status, 204)
  assert.deepEqual(res.headers.getSetCookie(), [cleared])
}))

test('GET /dashboard ignores the header and goes by the cookie alone', () => withApp(async (app, bearer, cookie) => {
  const res = await get(app, '/dashboard', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 302)
  assert.equal(res.headers.get('location'), '/auth/login')
  assert.equal((await get(app, '/dashboard', { Authorization: 'Bearer not-a-session', Cookie: `pawlaroid_session=${cookie}` })).status, 200)
}))

function addSession(app: StartedApp): string {
  const { id } = app.db.prepare(`SELECT id FROM users WHERE username = 'alex'`).get() as { id: number }
  return addDeviceSession(app.db, id, addDevice(app.db, id), 0)
}

function lastSeenAt(app: StartedApp): unknown[] {
  return app.db.prepare('SELECT last_seen_at FROM devices ORDER BY id').all().map((row) => row.last_seen_at)
}

function lastUsedAt(app: StartedApp): unknown[] {
  return app.db.prepare('SELECT last_used_at FROM sessions ORDER BY id').all().map((row) => row.last_used_at)
}

test('a device session used after the hour moves its own device’s last_seen_at and no other', () => withApp(async (app, _bearer, _cookie, clock) => {
  const token = addSession(app)
  addSession(app)
  clock.t = hour + 1
  assert.equal((await get(app, '/api/v1/me', { Authorization: `Bearer ${token}` })).status, 200)
  assert.deepEqual(lastUsedAt(app), [0, 0, hour + 1, 0])
  assert.deepEqual(lastSeenAt(app), [hour + 1, 0])
}))

test('a device session used within the hour leaves its device’s last_seen_at alone', () => withApp(async (app, _bearer, _cookie, clock) => {
  const token = addSession(app)
  clock.t = 59 * minute
  assert.equal((await get(app, '/api/v1/me', { Authorization: `Bearer ${token}` })).status, 200)
  assert.deepEqual(lastSeenAt(app), [0])
}))

test('a browser session’s update touches no device', () => withApp(async (app, _bearer, cookie, clock) => {
  addSession(app)
  addSession(app)
  clock.t = hour + 1
  assert.equal((await get(app, '/api/v1/me', { Cookie: `pawlaroid_session=${cookie}` })).status, 200)
  assert.deepEqual(lastUsedAt(app), [0, hour + 1, 0, 0])
  assert.deepEqual(lastSeenAt(app), [0, 0])
}))

test('a request knows its session’s device, or null for a browser session', () => withApp(async (app, bearer, cookie) => {
  const token = addSession(app)
  const { id } = app.db.prepare('SELECT id FROM devices').get() as { id: number }
  const deviceId = async (headers: Record<string, string>) => ((await (await get(app, '/test/device-id', headers)).json()) as { deviceId: number | null }).deviceId
  assert.equal(await deviceId({ Authorization: `Bearer ${token}` }), id)
  assert.equal(await deviceId({ Authorization: `Bearer ${bearer}` }), null)
  assert.equal(await deviceId({ Cookie: `pawlaroid_session=${cookie}` }), null)
}))

const notDevice = { error: 'Upload photos from the Pawlaroid app.', code: 'device_token_required' }

test('a route for devices lets a device’s token through and shows its device', () => withApp(async (app) => {
  const token = addSession(app)
  const { id } = app.db.prepare('SELECT id FROM devices').get() as { id: number }
  const res = await get(app, '/api/test/device-only', { Authorization: `Bearer ${token}` })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { deviceId: id })
}))

test('a route for devices refuses a cookie, and a cookie’s token as a bearer token, and closes the connection', () => withApp(async (app, bearer, cookie) => {
  const credentials: Record<string, string>[] = [{ Cookie: `pawlaroid_session=${cookie}` }, { Authorization: `Bearer ${bearer}` }]
  for (const headers of credentials) {
    const res = await get(app, '/api/test/device-only', headers)
    assert.equal(res.status, 403)
    assert.deepEqual(await res.json(), notDevice)
    assert.equal(res.headers.get('connection'), 'close')
  }
}))

test('a route for devices answers 401 and closes the connection with no session, and still clears a dead cookie', () => withApp(async (app) => {
  const none = await get(app, '/api/test/device-only', {})
  assert.equal(none.status, 401)
  assert.equal(none.headers.get('connection'), 'close')
  assert.deepEqual(none.headers.getSetCookie(), [])
  const dead = await get(app, '/api/test/device-only', { Cookie: 'pawlaroid_session=not-a-session' })
  assert.equal(dead.status, 401)
  assert.equal(dead.headers.get('connection'), 'close')
  assert.deepEqual(dead.headers.getSetCookie(), [cleared])
}))

test('a client sending a large body to a route for devices gets its 401 and its 403 every time', () => withApp(async (app, bearer, cookie) => {
  const body = Buffer.alloc(5 * 1024 * 1024)
  const attempts: [Record<string, string>, number, unknown][] = [
    [{}, 401, { error: 'Sign in first.' }],
    [{ Cookie: `pawlaroid_session=${cookie}` }, 403, notDevice],
    [{ Authorization: `Bearer ${bearer}` }, 403, notDevice],
  ]
  for (const method of ['POST', 'PUT']) {
    for (const [headers, status, expected] of attempts) {
      for (let i = 0; i < 10; i++) {
        const res = await fetch(`${app.base}/api/test/device-upload`, { method, headers, body })
        assert.equal(res.status, status)
        assert.deepEqual(await res.json(), expected)
      }
    }
  }
}))
