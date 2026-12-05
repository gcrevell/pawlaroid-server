import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const now = Date.UTC(2026, 11, 4, 12)

async function withSignedInApp(run: (app: StartedApp, cookie: string) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes, now: () => now })
  try {
    await createAccount(app)
    await run(app, `pupload_session=${sessionToken(await signIn(app))}`)
  } finally {
    await app.close()
  }
}

function makeCode(app: StartedApp, headers: Record<string, string> = {}, body?: string): Promise<Response> {
  return fetch(`${app.base}/api/v1/pairing-codes`, { method: 'POST', headers, body })
}

test('a signed-in user makes a pairing code that expires in 3 minutes', () => withSignedInApp(async (app, cookie) => {
  const res = await makeCode(app, { Cookie: cookie })
  assert.equal(res.status, 201)
  const body = await res.json() as { id: string; code: string; expiresAt: string }
  assert.deepEqual(Object.keys(body), ['id', 'code', 'expiresAt'])
  assert.match(body.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  assert.match(body.code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/)
  assert.equal(body.expiresAt, new Date(now + 3 * 60 * 1000).toISOString())
}))

test('each request makes a different code and id', () => withSignedInApp(async (app, cookie) => {
  const first = await (await makeCode(app, { Cookie: cookie })).json() as { id: string; code: string }
  const second = await (await makeCode(app, { Cookie: cookie })).json() as { id: string; code: string }
  assert.notEqual(first.code, second.code)
  assert.notEqual(first.id, second.id)
}))

test('a body sent with the request is ignored', () => withSignedInApp(async (app, cookie) => {
  const res = await makeCode(app, { Cookie: cookie, 'Content-Type': 'application/json' }, '{"name":"Alex’s iPhone"}')
  assert.equal(res.status, 201)
}))

test('making a pairing code without a session gets 401', () => withSignedInApp(async (app) => {
  const res = await makeCode(app)
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), { error: 'Sign in first.' })
}))

test('a cross-site request to make a pairing code gets 403', () => withSignedInApp(async (app, cookie) => {
  const res = await makeCode(app, { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' })
  assert.equal(res.status, 403)
  assert.deepEqual(await res.json(), { error: 'Pupload only accepts this from its own pages.' })
}))
