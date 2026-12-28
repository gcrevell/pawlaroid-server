import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { sessionLifetime } from '../server/sessions/sessions.ts'
import { webDir } from '../server/web-files.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const cleared = 'pawlaroid_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'

async function withApp(run: (app: StartedApp, token: string, clock: { t: number }) => Promise<void>): Promise<void> {
  const clock = { t: 0 }
  const app = await startApp({ routes: v1Routes, webDir, now: () => clock.t })
  try {
    await createAccount(app)
    await run(app, sessionToken(await signIn(app)), clock)
  } finally {
    await app.close()
  }
}

function assertSentToSignIn(res: Response, setCookie: string[]): void {
  assert.equal(res.status, 302)
  assert.equal(res.headers.get('location'), '/auth/login')
  assert.deepEqual(res.headers.getSetCookie(), setCookie)
}

test('/ redirects to the Dashboard, signed in or not', () => withApp(async (app, token) => {
  for (const method of ['GET', 'HEAD']) {
    for (const cookie of ['', `pawlaroid_session=${token}`]) {
      const res = await fetch(`${app.base}/`, { method, redirect: 'manual', headers: { Cookie: cookie } })
      assert.equal(res.status, 302)
      assert.equal(res.headers.get('location'), '/dashboard')
    }
  }
}))

function dashboard(app: StartedApp, token?: string, method = 'GET'): Promise<Response> {
  return fetch(`${app.base}/dashboard`, { method, redirect: 'manual', headers: token === undefined ? {} : { Cookie: `pawlaroid_session=${token}` } })
}

test('GET /dashboard sends someone who isn\'t signed in to the sign-in page, without the page', () => withApp(async (app) => {
  for (const method of ['GET', 'HEAD']) {
    const res = await dashboard(app, undefined, method)
    assertSentToSignIn(res, [])
    assert.equal(await res.text(), '')
  }
}))

test('GET /dashboard clears a cookie for a session that no longer exists, and sends it to sign in', () => withApp(async (app) => {
  assertSentToSignIn(await dashboard(app, 'not-a-session'), [cleared])
}))

test('GET /dashboard still counts a session idle for exactly its lifetime as signed in', () => withApp(async (app, token, clock) => {
  clock.t = sessionLifetime
  assert.equal((await dashboard(app, token)).status, 200)
}))

test('GET /dashboard ends a session idle for longer than its lifetime, and sends it to sign in', () => withApp(async (app, token, clock) => {
  clock.t = sessionLifetime + 1
  assertSentToSignIn(await dashboard(app, token), [cleared])
  assert.deepEqual(app.db.prepare('SELECT id FROM sessions').all(), [])
}))

test('GET /dashboard answers the page once signed in',() => withApp(async (app, token) => {
  const res = await dashboard(app, token)
  assert.equal(res.status, 200)
  assert.match(await res.text(), /<title>Dashboard · Pawlaroid<\/title>/)
}))

test('GET /dashboard asks browsers not to keep the page, so Back after signing out asks again', () => withApp(async (app, token) => {
  assert.equal((await dashboard(app, token)).headers.get('cache-control'), 'no-store')
  assert.equal((await fetch(`${app.base}/dashboard.js`)).headers.get('cache-control'), null)
}))

test('the files the Dashboard loads stay public', () => withApp(async (app) => {
  assert.equal((await fetch(`${app.base}/dashboard.js`)).status, 200)
}))
