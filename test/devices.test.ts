import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const day = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 10, 28, 18)

async function withApp(run: (app: StartedApp, userId: number, cookie: string) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes, now: () => now })
  try {
    await createAccount(app)
    const { id } = app.db.prepare(`SELECT id FROM users WHERE username = 'alex'`).get() as { id: number }
    await run(app, id, `pawlaroid_session=${sessionToken(await signIn(app))}`)
  } finally {
    await app.close()
  }
}

function listDevices(app: StartedApp, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${app.base}/api/v1/devices`, { headers })
}

test('a user’s devices come back most recently seen first, with archived ones included', () => withApp(async (app, userId, cookie) => {
  const old = addDevice(app.db, userId, { name: 'Old iPad', lastSeenAt: now - 30 * day, archivedAt: now - 7 * day })
  const recent = addDevice(app.db, userId, { name: 'Alex’s iPhone', lastSeenAt: now - 60 * 1000 })
  const middle = addDevice(app.db, userId, { name: 'Alex’s Mac', lastSeenAt: now - day })
  const res = await listDevices(app, { Cookie: cookie })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), {
    devices: [
      { id: recent, name: 'Alex’s iPhone', model: 'iPhone17,1', createdAt: '1970-01-01T00:00:00.000Z', lastSeenAt: '2026-11-28T17:59:00.000Z', archivedAt: null, current: false },
      { id: middle, name: 'Alex’s Mac', model: 'iPhone17,1', createdAt: '1970-01-01T00:00:00.000Z', lastSeenAt: '2026-11-27T18:00:00.000Z', archivedAt: null, current: false },
      { id: old, name: 'Old iPad', model: 'iPhone17,1', createdAt: '1970-01-01T00:00:00.000Z', lastSeenAt: '2026-10-29T18:00:00.000Z', archivedAt: '2026-11-21T18:00:00.000Z', current: false },
    ],
  })
}))

test('an account with no devices gets an empty list', () => withApp(async (app, _userId, cookie) => {
  assert.deepEqual(await (await listDevices(app, { Cookie: cookie })).json(), { devices: [] })
}))

test('of two devices last seen at the same moment, the one added later comes first', () => withApp(async (app, userId, cookie) => {
  // SQLite reads the rows in install_id order, so without the query's id tie-break these would come out in the order they were added.
  const earlier = addDevice(app.db, userId, { installId: 'a', lastSeenAt: now })
  const later = addDevice(app.db, userId, { installId: 'b', lastSeenAt: now })
  const { devices } = await (await listDevices(app, { Cookie: cookie })).json() as { devices: { id: number }[] }
  assert.deepEqual(devices.map((device) => device.id), [later, earlier])
}))

test('another user’s devices are left out', () => withApp(async (app, userId, cookie) => {
  const { lastInsertRowid } = app.db.prepare(`INSERT INTO users (username, created_at) VALUES ('sam', 0)`).run()
  addDevice(app.db, Number(lastInsertRowid), { name: 'Sam’s iPhone' })
  const mine = addDevice(app.db, userId)
  const { devices } = await (await listDevices(app, { Cookie: cookie })).json() as { devices: { id: number }[] }
  assert.deepEqual(devices.map((device) => device.id), [mine])
}))

test('current is true only for the device whose token made the request', () => withApp(async (app, userId, cookie) => {
  addDevice(app.db, userId, { name: 'Alex’s iPhone', lastSeenAt: now })
  const mac = addDevice(app.db, userId, { name: 'Alex’s Mac', lastSeenAt: now - day })
  const token = addDeviceSession(app.db, userId, mac, now)
  const currentOf = async (headers: Record<string, string>) => {
    const { devices } = await (await listDevices(app, headers)).json() as { devices: { id: number; current: boolean }[] }
    return devices.filter((device) => device.current).map((device) => device.id)
  }
  assert.deepEqual(await currentOf({ Authorization: `Bearer ${token}` }), [mac])
  assert.deepEqual(await currentOf({ Cookie: cookie }), [])
}))

test('listing devices without a session gets 401', () => withApp(async (app) => {
  const res = await listDevices(app)
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), { error: 'Sign in first.' })
}))
