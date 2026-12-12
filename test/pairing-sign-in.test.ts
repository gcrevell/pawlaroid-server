import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const now = Date.UTC(2026, 11, 4, 12)
const device = { installId: '123e4567-e89b-12d3-a456-426614174000', name: 'Alex’s iPhone', model: 'iPhone16,2' }
const noCode = { error: 'That pairing code is wrong, used or expired. Make a new one on the Devices page.' }

async function withSignedInApp(run: (app: StartedApp, cookie: string, clock: { t: number }) => Promise<void>): Promise<void> {
  const clock = { t: now }
  const app = await startApp({ routes: v1Routes, now: () => clock.t })
  try {
    await createAccount(app)
    await run(app, `pawlaroid_session=${sessionToken(await signIn(app))}`, clock)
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
  assert.deepEqual(await res.json(), { error: 'Pawlaroid only accepts this from its own pages.' })
}))

async function newCode(app: StartedApp, cookie: string): Promise<string> {
  return ((await (await makeCode(app, { Cookie: cookie })).json()) as { code: string }).code
}

function signInWithCode(app: StartedApp, fields: Record<string, unknown>): Promise<Response> {
  return fetch(`${app.base}/api/v1/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device, ...fields }),
  })
}

test('a pairing code signs a device in to the account that made it, with a token and no cookie', () => withSignedInApp(async (app, cookie) => {
  app.db.prepare(`INSERT INTO users (username, is_admin, created_at) VALUES ('sam', 0, 0)`).run()
  const res = await signInWithCode(app, { pairingCode: await newCode(app, cookie) })
  assert.equal(res.status, 201)
  assert.deepEqual(res.headers.getSetCookie(), [])
  const body = await res.json() as { user: { username: string; isOwner: boolean }; token: string; device: { id: number; name: string } }
  assert.deepEqual(Object.keys(body), ['user', 'token', 'device'])
  assert.equal(body.user.username, 'alex')
  assert.equal(body.user.isOwner, true)
  assert.deepEqual(body.device, { id: 1, name: 'Alex’s iPhone' })

  const row = app.db.prepare('SELECT users.username FROM devices JOIN users ON users.id = devices.user_id').get() as { username: string }
  assert.equal(row.username, 'alex')
  const me = await fetch(`${app.base}/api/v1/me`, { headers: { Authorization: `Bearer ${body.token}` } })
  assert.equal(((await me.json()) as { user: { username: string } }).user.username, 'alex')
}))

test('a second account’s pairing code signs in as not the owner', () => withSignedInApp(async (app) => {
  app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) SELECT 'sam', password_hash, 0, 0 FROM users WHERE username = 'alex'`).run()
  const sam = `pawlaroid_session=${sessionToken(await signIn(app, { username: 'sam' }))}`
  const res = await signInWithCode(app, { pairingCode: await newCode(app, sam) })
  assert.equal(res.status, 201)
  const { user } = await res.json() as { user: { username: string; isOwner: boolean } }
  assert.equal(user.username, 'sam')
  assert.equal(user.isOwner, false)
}))

test('the code can be typed in lowercase and without its hyphens', () => withSignedInApp(async (app, cookie) => {
  const code = await newCode(app, cookie)
  assert.equal((await signInWithCode(app, { pairingCode: code.toLowerCase().replaceAll('-', '') })).status, 201)
}))

test('a wrong, used or expired code gets 401', () => withSignedInApp(async (app, cookie, clock) => {
  const wrong = await signInWithCode(app, { pairingCode: '2222-2222-2222' })
  assert.equal(wrong.status, 401)
  assert.deepEqual(await wrong.json(), noCode)

  const used = await newCode(app, cookie)
  assert.equal((await signInWithCode(app, { pairingCode: used })).status, 201)
  const again = await signInWithCode(app, { pairingCode: used })
  assert.equal(again.status, 401)
  assert.deepEqual(await again.json(), noCode)

  const expired = await newCode(app, cookie)
  clock.t += 3 * 60 * 1000
  const late = await signInWithCode(app, { pairingCode: expired })
  assert.equal(late.status, 401)
  assert.deepEqual(await late.json(), noCode)
}))

test('a malformed body leaves the code usable', () => withSignedInApp(async (app, cookie) => {
  const pairingCode = await newCode(app, cookie)
  for (const fields of [{ pairingCode: 7 }, { pairingCode, device: 'iPhone' }, { pairingCode, device: { ...device, installId: 'not-a-uuid' } }]) {
    assert.equal((await signInWithCode(app, fields)).status, 400)
  }
  assert.equal((await signInWithCode(app, { pairingCode })).status, 201)
}))

test('a pairingCode without a device gets 400 and the code stays usable', () => withSignedInApp(async (app, cookie) => {
  const pairingCode = await newCode(app, cookie)
  const res = await signInWithCode(app, { pairingCode, device: undefined })
  assert.equal(res.status, 400)
  assert.deepEqual(await res.json(), { error: 'Send device as an object with installId, name and model.' })
  assert.equal((await signInWithCode(app, { pairingCode })).status, 201)
}))

test('a username with a pairingCode gets 400 and the code stays usable', () => withSignedInApp(async (app, cookie) => {
  const pairingCode = await newCode(app, cookie)
  const res = await signInWithCode(app, { pairingCode, username: 'alex', password: 'a long passphrase' })
  assert.equal(res.status, 400)
  assert.deepEqual(await res.json(), { error: 'Send either a username and password or a pairingCode, not both.' })
  assert.equal((await signInWithCode(app, { pairingCode })).status, 201)
}))

test('malformed bodies do not count toward the pause', () => withSignedInApp(async (app, cookie) => {
  for (let n = 0; n < 4; n++) {
    for (const fields of [{ pairingCode: 7 }, { pairingCode: '2222-2222-2222', device: 'iPhone' }, { pairingCode: '2222-2222-2222', username: 'alex' }]) {
      assert.equal((await signInWithCode(app, fields)).status, 400)
    }
  }
  assert.equal((await signInWithCode(app, { pairingCode: await newCode(app, cookie) })).status, 201)
}))

test('10 wrong codes pause pairing, and a right code before that starts the count over', () => withSignedInApp(async (app, cookie) => {
  for (let n = 0; n < 9; n++) assert.equal((await signInWithCode(app, { pairingCode: '2222-2222-2222' })).status, 401)
  assert.equal((await signInWithCode(app, { pairingCode: await newCode(app, cookie) })).status, 201)
  for (let n = 0; n < 10; n++) assert.equal((await signInWithCode(app, { pairingCode: '2222-2222-2222' })).status, 401)

  const res = await signInWithCode(app, { pairingCode: await newCode(app, cookie) })
  assert.equal(res.status, 429)
  assert.equal(res.headers.get('Retry-After'), '900')
  assert.deepEqual(await res.json(), { error: 'Too many failed sign-ins. Try again in 15 minutes.' })
}))

async function newCodeWithId(app: StartedApp, cookie: string): Promise<{ id: string; code: string }> {
  return (await (await makeCode(app, { Cookie: cookie })).json()) as { id: string; code: string }
}

async function statusOf(app: StartedApp, cookie: string, id: string): Promise<unknown> {
  const res = await fetch(`${app.base}/api/v1/pairing-codes/${id}`, { headers: { Cookie: cookie } })
  assert.equal(res.status, 200)
  return res.json()
}

test('a new code reads pending, and used with its device after a sign-in', () => withSignedInApp(async (app, cookie) => {
  const { id, code } = await newCodeWithId(app, cookie)
  assert.deepEqual(await statusOf(app, cookie, id), { status: 'pending', device: null })

  const signedIn = await (await signInWithCode(app, { pairingCode: code })).json() as { device: { id: number; name: string } }
  assert.deepEqual(await statusOf(app, cookie, id), { status: 'used', device: signedIn.device })
}))

test('a used code reads expired once its 3 minutes are up', () => withSignedInApp(async (app, cookie, clock) => {
  const { id, code } = await newCodeWithId(app, cookie)
  const res = await signInWithCode(app, { pairingCode: code })
  assert.equal(res.status, 201)
  const { device: signedInDevice } = await res.json() as { device: { id: number; name: string } }
  clock.t += 3 * 60 * 1000 - 1
  assert.deepEqual(await statusOf(app, cookie, id), { status: 'used', device: signedInDevice })
  clock.t += 1
  assert.deepEqual(await statusOf(app, cookie, id), { status: 'expired', device: null })
}))

test('a used code whose device is gone reads used with no device', () => withSignedInApp(async (app, cookie) => {
  const { id, code } = await newCodeWithId(app, cookie)
  assert.equal((await signInWithCode(app, { pairingCode: code })).status, 201)
  app.db.prepare('DELETE FROM devices').run()
  assert.deepEqual(await statusOf(app, cookie, id), { status: 'used', device: null })
}))

test('a used code never names another user’s device', () => withSignedInApp(async (app, cookie) => {
  const { id, code } = await newCodeWithId(app, cookie)
  assert.equal((await signInWithCode(app, { pairingCode: code })).status, 201)
  app.db.prepare(`INSERT INTO users (username, created_at) VALUES ('sam', 0)`).run()
  app.db.prepare(`UPDATE devices SET user_id = (SELECT id FROM users WHERE username = 'sam')`).run()
  assert.deepEqual(await statusOf(app, cookie, id), { status: 'used', device: null })
}))

test('a replaced code, an unknown id and another user’s code read expired', () => withSignedInApp(async (app, cookie) => {
  const replaced = await newCodeWithId(app, cookie)
  const newer = await newCodeWithId(app, cookie)
  assert.deepEqual(await statusOf(app, cookie, replaced.id), { status: 'expired', device: null })
  assert.deepEqual(await statusOf(app, cookie, 'no-such-code'), { status: 'expired', device: null })

  app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) SELECT 'sam', password_hash, 0, 0 FROM users WHERE username = 'alex'`).run()
  const sam = `pawlaroid_session=${sessionToken(await signIn(app, { username: 'sam' }))}`
  assert.deepEqual(await statusOf(app, sam, newer.id), { status: 'expired', device: null })
}))

test('a bearer token can ask for a code’s status', () => withSignedInApp(async (app, cookie) => {
  const { id } = await newCodeWithId(app, cookie)
  const { token } = await (await signIn(app, { device })).json() as { token: string }
  const res = await fetch(`${app.base}/api/v1/pairing-codes/${id}`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { status: 'pending', device: null })
}))

test('asking for a code’s status without a session gets 401', () => withSignedInApp(async (app, cookie) => {
  const { id } = await newCodeWithId(app, cookie)
  const res = await fetch(`${app.base}/api/v1/pairing-codes/${id}`)
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), { error: 'Sign in first.' })
}))
