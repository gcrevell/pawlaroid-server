import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { defaultSettings } from '../server/settings/default-settings.ts'
import { v1Routes } from '../server/api/v1/routes.ts'
import { createAccount, password, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const noMatch = { error: "That username and password don't match an account." }

async function withAccount(run: (app: StartedApp) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes })
  try {
    await createAccount(app)
    await run(app)
  } finally {
    await app.close()
  }
}

function sessionRows(app: StartedApp): Record<string, unknown>[] {
  return app.db.prepare('SELECT * FROM sessions').all().map((row) => ({ ...row }))
}

test('signing in answers 201 with the user and a session cookie', () => withAccount(async (app) => {
  const res = await signIn(app)
  assert.equal(res.status, 201)
  const body = await res.json() as { user: { id: number; username: string; isAdmin: boolean; isOwner: boolean; createdAt: string } }
  assert.deepEqual(Object.keys(body), ['user'])
  const { user } = body
  assert.deepEqual(Object.keys(user), ['id', 'username', 'isAdmin', 'isOwner', 'createdAt'])
  assert.equal(user.username, 'alex')
  assert.equal(user.isAdmin, true)
  assert.equal(user.isOwner, true)
  const cookies = res.headers.getSetCookie()
  assert.equal(cookies.length, 1)
  assert.match(cookies[0], /^pawlaroid_session=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000$/)
}))

test('a second account signs in as not the owner', () => withAccount(async (app) => {
  app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) SELECT 'sam', password_hash, 0, 0 FROM users WHERE username = 'alex'`).run()
  const { user } = await (await signIn(app, { username: 'sam' })).json() as { user: { isOwner: boolean } }
  assert.equal(user.isOwner, false)
}))

test('the username works in another case', () => withAccount(async (app) => {
  const res = await signIn(app, { username: 'ALEX' })
  assert.equal(res.status, 201)
  assert.equal(((await res.json()) as { user: { username: string } }).user.username, 'alex')
}))

test('the sessions table holds the hash of the token, and not the token', () => withAccount(async (app) => {
  const res = await signIn(app)
  const token = sessionToken(res)
  const rows = sessionRows(app)
  assert.equal(rows.length, 1)
  const row = rows[0] as { token_hash: Uint8Array }
  assert.ok(Buffer.from(row.token_hash).equals(createHash('sha256').update(token).digest()))
  for (const value of Object.values(row)) assert.notEqual(value, token)
}))

test('a wrong password and an unknown username get the same 401', () => withAccount(async (app) => {
  const wrongPassword = await signIn(app, { password: 'not the passphrase' })
  const unknownUser = await signIn(app, { username: 'sam' })
  assert.equal(wrongPassword.status, 401)
  assert.equal(unknownUser.status, 401)
  assert.deepEqual(await wrongPassword.json(), noMatch)
  assert.deepEqual(await unknownUser.json(), noMatch)
  assert.equal(sessionRows(app).length, 0)
}))

test('an account with no password cannot sign in', () => withAccount(async (app) => {
  app.db.prepare(`INSERT INTO users (username, password_hash, created_at) VALUES ('sam', '', 0)`).run()
  for (const attempt of ['', password, 'sam']) {
    const res = await signIn(app, { username: 'sam', password: attempt })
    assert.equal(res.status, 401)
    assert.deepEqual(await res.json(), noMatch)
  }
  assert.equal(sessionRows(app).length, 0)
}))

test('a missing field gets 400', () => withAccount(async (app) => {
  for (const field of ['username', 'password']) {
    const res = await signIn(app, { [field]: undefined })
    assert.equal(res.status, 400)
    assert.deepEqual(await res.json(), { error: 'Send username and password, each as a string.' })
  }
}))

test('signing in twice makes two sessions', () => withAccount(async (app) => {
  const first = await signIn(app)
  const second = await signIn(app)
  assert.notEqual(first.headers.getSetCookie()[0], second.headers.getSetCookie()[0])
  assert.equal(sessionRows(app).length, 2)
}))

async function withPublicUrl(publicUrl: string, run: (app: StartedApp) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes, settings: { ...defaultSettings, publicUrl } })
  try {
    await createAccount(app)
    await run(app)
  } finally {
    await app.close()
  }
}

test('with an https publicUrl, the cookie is Secure and named __Host-pawlaroid_session', () => withPublicUrl('https://pawlaroid.example.com', async (app) => {
  const res = await signIn(app)
  const cookies = res.headers.getSetCookie()
  assert.equal(cookies.length, 1)
  assert.match(cookies[0], /^__Host-pawlaroid_session=[A-Za-z0-9_-]{43}; Secure; HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000$/)
  const token = sessionToken(res)

  const signedIn = await fetch(`${app.base}/api/v1/me`, { headers: { Cookie: `__Host-pawlaroid_session=${token}` } })
  assert.equal(signedIn.status, 200)

  const plainName = await fetch(`${app.base}/api/v1/me`, { headers: { Cookie: `pawlaroid_session=${token}` } })
  assert.equal(plainName.status, 401)
  assert.deepEqual(plainName.headers.getSetCookie(), [])

  const out = await fetch(`${app.base}/api/v1/sessions/current`, { method: 'DELETE', headers: { Cookie: `__Host-pawlaroid_session=${token}` } })
  assert.equal(out.status, 204)
  assert.deepEqual(out.headers.getSetCookie(), ['__Host-pawlaroid_session=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'])
}))

test('with an http publicUrl, the cookie is the plain one', () => withPublicUrl('http://192.0.2.10:7875', async (app) => {
  const res = await signIn(app)
  assert.match(res.headers.getSetCookie()[0], /^pawlaroid_session=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000$/)
}))

const installId = '123e4567-e89b-12d3-a456-426614174000'
const device = { installId, name: 'Alex’s iPhone', model: 'iPhone16,2' }

interface TokenAnswer {
  user: { id: number; username: string }
  token: string
  device: { id: number; name: string }
}

function deviceRows(app: StartedApp): Record<string, unknown>[] {
  return app.db.prepare('SELECT * FROM devices ORDER BY id').all().map((row) => ({ ...row }))
}

test('signing in with a device answers with a token and no cookie', () => withAccount(async (app) => {
  const res = await signIn(app, { device })
  assert.equal(res.status, 201)
  assert.deepEqual(res.headers.getSetCookie(), [])
  const body = await res.json() as TokenAnswer
  assert.deepEqual(Object.keys(body), ['user', 'token', 'device'])
  assert.equal(body.user.username, 'alex')
  assert.match(body.token, /^[A-Za-z0-9_-]{43}$/)
  assert.deepEqual(body.device, { id: 1, name: 'Alex’s iPhone' })
  const session = app.db.prepare('SELECT device_id FROM sessions').get() as { device_id: number }
  assert.equal(session.device_id, body.device.id)

  const me = await fetch(`${app.base}/api/v1/me`, { headers: { Authorization: `Bearer ${body.token}` } })
  assert.equal(me.status, 200)
  assert.equal(((await me.json()) as { user: { username: string } }).user.username, 'alex')
}))

test('signing in again with the same installId keeps the device and overwrites its name and model', () => withAccount(async (app) => {
  const first = await (await signIn(app, { device })).json() as TokenAnswer
  const second = await (await signIn(app, { device: { ...device, installId: installId.toUpperCase(), name: 'Work iPhone', model: 'iPhone17,1' } })).json() as TokenAnswer
  assert.equal(second.device.id, first.device.id)
  assert.equal(second.device.name, 'Work iPhone')
  const rows = deviceRows(app)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, 'Work iPhone')
  assert.equal(rows[0].model, 'iPhone17,1')
  assert.equal(sessionRows(app).length, 2)
  const firstToken = await fetch(`${app.base}/api/v1/me`, { headers: { Authorization: `Bearer ${first.token}` } })
  assert.equal(firstToken.status, 200)
}))

test('signing in again keeps when the device was added and moves when it was last seen', async () => {
  const clock = { t: 1000 }
  const app = await startApp({ routes: v1Routes, now: () => clock.t })
  try {
    await createAccount(app)
    await signIn(app, { device })
    clock.t = 5000
    await signIn(app, { device })
    const [row] = deviceRows(app)
    assert.equal(row.created_at, 1000)
    assert.equal(row.last_seen_at, 5000)
  } finally {
    await app.close()
  }
})

test('signing in again brings back an archived device', () => withAccount(async (app) => {
  await signIn(app, { device })
  app.db.prepare('UPDATE devices SET archived_at = 1').run()
  await signIn(app, { device })
  assert.equal(deviceRows(app)[0].archived_at, null)
}))

test("another user's installId makes a new device", () => withAccount(async (app) => {
  app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) SELECT 'sam', password_hash, 0, 0 FROM users WHERE username = 'alex'`).run()
  const alex = await (await signIn(app, { device })).json() as TokenAnswer
  const sam = await (await signIn(app, { username: 'sam', device })).json() as TokenAnswer
  assert.notEqual(sam.device.id, alex.device.id)
  assert.equal(deviceRows(app).length, 2)
}))

test('a device that breaks a rule gets 400 and makes no session or device', () => withAccount(async (app) => {
  for (const bad of [null, 'iPhone', { ...device, installId: 'not-a-uuid' }, { ...device, name: '' }, { ...device, model: undefined }]) {
    const res = await signIn(app, { device: bad })
    assert.equal(res.status, 400)
  }
  assert.equal(sessionRows(app).length, 0)
  assert.equal(deviceRows(app).length, 0)
}))

test('a device that breaks a rule does not count against the sign-in limit', () => withAccount(async (app) => {
  for (let n = 0; n < 12; n++) assert.equal((await signIn(app, { device: 'iPhone' })).status, 400)
  assert.equal((await signIn(app, { device })).status, 201)
}))

test('a wrong password with a device gets the same 401 and makes no device', () => withAccount(async (app) => {
  const res = await signIn(app, { password: 'not the passphrase', device })
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), noMatch)
  assert.equal(deviceRows(app).length, 0)
}))
