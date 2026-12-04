import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { createSession, sessionLifetime } from '../server/sessions/sessions.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const hour = 60 * 60 * 1000
const cleared = 'pupload_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'

async function withApp(run: (app: StartedApp, bearerToken: string, cookieToken: string, clock: { t: number }) => Promise<void>): Promise<void> {
  const clock = { t: 0 }
  const app = await startApp({ routes: v1Routes, now: () => clock.t })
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

test('a bearer token signs in without a cookie and sets none', () => withApp(async (app, bearer) => {
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
}))

test('the Bearer scheme matches without regard to case', () => withApp(async (app, bearer) => {
  assert.equal((await get(app, '/api/v1/me', { Authorization: `bEaReR ${bearer}` })).status, 200)
}))

test('the header wins over a valid cookie, and a bad token gets 401 with no Set-Cookie', () => withApp(async (app, _bearer, cookie) => {
  const res = await get(app, '/api/v1/me', { Authorization: 'Bearer not-a-session', Cookie: `pupload_session=${cookie}` })
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), { error: 'Sign in first.' })
  assert.deepEqual(res.headers.getSetCookie(), [])
}))

test('the header wins over a cookie that is not valid', () => withApp(async (app, bearer) => {
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}`, Cookie: 'pupload_session=not-a-session' })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
}))

test('a scheme other than Bearer, or a malformed header, gets 401 even with a valid cookie', () => withApp(async (app, bearer, cookie) => {
  for (const authorization of [`Basic ${bearer}`, bearer, 'Bearer', `Bearer ${bearer} extra`]) {
    const res = await get(app, '/api/v1/me', { Authorization: authorization, Cookie: `pupload_session=${cookie}` })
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

test('a bearer token used after the hour updates last_used_at and sends no cookie', () => withApp(async (app, bearer, _cookie, clock) => {
  clock.t = hour + 1
  const res = await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 200)
  assert.deepEqual(res.headers.getSetCookie(), [])
  assert.deepEqual(app.db.prepare('SELECT last_used_at FROM sessions ORDER BY id').all().map((row) => row.last_used_at), [hour + 1, 0])
}))

test('signing out by token deletes the session and sends no cookie', () => withApp(async (app, bearer, cookie) => {
  const res = await fetch(`${app.base}/api/v1/sessions/current`, { method: 'DELETE', headers: { Authorization: `Bearer ${bearer}` } })
  assert.equal(res.status, 204)
  assert.deepEqual(res.headers.getSetCookie(), [])
  assert.equal(sessionCount(app), 1)
  assert.equal((await get(app, '/api/v1/me', { Authorization: `Bearer ${bearer}` })).status, 401)
  assert.equal((await get(app, '/api/v1/me', { Cookie: `pupload_session=${cookie}` })).status, 200)
}))

test('signing out with a cookie still clears it', () => withApp(async (app, _bearer, cookie) => {
  const res = await fetch(`${app.base}/api/v1/sessions/current`, { method: 'DELETE', headers: { Cookie: `pupload_session=${cookie}` } })
  assert.equal(res.status, 204)
  assert.deepEqual(res.headers.getSetCookie(), [cleared])
}))

test('GET / ignores the header', () => withApp(async (app, bearer) => {
  const res = await get(app, '/', { Authorization: `Bearer ${bearer}` })
  assert.equal(res.status, 302)
  assert.equal(res.headers.get('location'), '/auth/login')
}))
