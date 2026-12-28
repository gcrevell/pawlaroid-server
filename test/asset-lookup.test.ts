import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { addAsset, addAssetFile } from './helpers/add-asset.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const alex = 1
const sam = 2

interface Found {
  id: number
  cloudId: string | null
  localId: string
  modifiedAt: string | null
  files: { type: string, sha256: string, isNewest: boolean }[]
}

async function withApp(run: (app: StartedApp, deviceId: number, lookup: (body: unknown) => Promise<Response>) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes, now: () => 0 })
  try {
    await createAccount(app)
    app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) VALUES ('sam', 'x', 0, 0)`).run()
    const deviceId = addDevice(app.db, alex)
    const token = addDeviceSession(app.db, alex, deviceId, 0)
    const lookup = (body: unknown): Promise<Response> => fetch(`${app.base}/api/v1/assets/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    await run(app, deviceId, lookup)
  } finally {
    await app.close()
  }
}

async function found(res: Response): Promise<Found[]> {
  assert.equal(res.status, 200)
  return ((await res.json()) as { assets: Found[] }).assets
}

test('a cloud ID finds an asset that another device of the account sent', () => withApp(async (app, _deviceId, lookup) => {
  const other = addDevice(app.db, alex, { name: 'Alex’s iPad' })
  const id = addAsset(app.db, alex, { deviceId: other, cloudId: 'cloud-1', localId: 'ipad-1' })
  assert.deepEqual(await found(await lookup({ cloudIds: ['cloud-1', 'cloud-2'], localIds: [] })), [
    { cloudId: 'cloud-1', localId: 'ipad-1', id, modifiedAt: null, files: [] },
  ])
}))

test('a local ID finds only this device’s assets that have no cloud ID', () => withApp(async (app, deviceId, lookup) => {
  const other = addDevice(app.db, alex, { name: 'Alex’s iPad' })
  const mine = addAsset(app.db, alex, { deviceId, localId: 'local-1' })
  addAsset(app.db, alex, { deviceId, cloudId: 'cloud-2', localId: 'local-2' })
  addAsset(app.db, alex, { deviceId: other, localId: 'local-3' })
  const ids = { cloudIds: [], localIds: ['local-1', 'local-2', 'local-3'] }
  assert.deepEqual((await found(await lookup(ids))).map(({ id }) => id), [mine])
}))

test('another account’s assets don’t show', () => withApp(async (app, _deviceId, lookup) => {
  const samsPhone = addDevice(app.db, sam)
  addAsset(app.db, sam, { deviceId: samsPhone, cloudId: 'cloud-1', localId: 'local-1' })
  addAsset(app.db, sam, { deviceId: samsPhone, localId: 'local-2' })
  assert.deepEqual(await found(await lookup({ cloudIds: ['cloud-1'], localIds: ['local-2'] })), [])
}))

test('an asset appears once, however many times or ways it is asked for', () => withApp(async (app, deviceId, lookup) => {
  const id = addAsset(app.db, alex, { deviceId, cloudId: 'cloud-1', localId: 'local-1' })
  const res = await lookup({ cloudIds: ['cloud-1', 'cloud-1'], localIds: ['local-1', 'local-1'] })
  assert.deepEqual((await found(res)).map((asset) => asset.id), [id])
}))

test('only stored files are listed, as lowercase hex, and the time as ISO 8601', () => withApp(async (app, deviceId, lookup) => {
  const id = addAsset(app.db, alex, { deviceId, localId: 'local-1' })
  app.db.prepare('UPDATE assets SET modified_at = ? WHERE id = ?').run(Date.UTC(2026, 11, 6, 18, 20), id)
  addAssetFile(app.db, id, { type: 'photo', sha256: Buffer.alloc(32, 0xab), storedAt: 5 })
  addAssetFile(app.db, id, { type: 'fullSizePhoto', sha256: Buffer.alloc(32, 2) })
  addAssetFile(app.db, id, { type: 'pairedVideo', sha256: Buffer.alloc(32, 3), storedAt: 5, removedAt: 9 })
  assert.deepEqual(await found(await lookup({ cloudIds: [], localIds: ['local-1'] })), [
    { cloudId: null, localId: 'local-1', id, modifiedAt: '2026-12-06T18:20:00.000Z', files: [{ type: 'photo', sha256: 'ab'.repeat(32), isNewest: true }] },
  ])
}))

test('each asset gets its own files, in order of id', () => withApp(async (app, deviceId, lookup) => {
  const first = addAsset(app.db, alex, { deviceId, localId: 'local-1' })
  const second = addAsset(app.db, alex, { deviceId, localId: 'local-2' })
  const third = addAsset(app.db, alex, { deviceId, localId: 'local-3' })
  addAssetFile(app.db, third, { type: 'photo', sha256: Buffer.alloc(32, 3), storedAt: 5 })
  addAssetFile(app.db, first, { type: 'photo', sha256: Buffer.alloc(32, 1), storedAt: 5 })
  addAssetFile(app.db, first, { type: 'pairedVideo', sha256: Buffer.alloc(32, 2), storedAt: 5 })
  assert.deepEqual(await found(await lookup({ cloudIds: [], localIds: ['local-3', 'local-2', 'local-1'] })), [
    { cloudId: null, localId: 'local-1', id: first, modifiedAt: null, files: [{ type: 'photo', sha256: '01'.repeat(32), isNewest: true }, { type: 'pairedVideo', sha256: '02'.repeat(32), isNewest: true }] },
    { cloudId: null, localId: 'local-2', id: second, modifiedAt: null, files: [] },
    { cloudId: null, localId: 'local-3', id: third, modifiedAt: null, files: [{ type: 'photo', sha256: '03'.repeat(32), isNewest: true }] },
  ])
}))

test('a cookie session gets 403 device_token_required', () => withApp(async (app) => {
  const cookie = sessionToken(await signIn(app))
  const res = await fetch(`${app.base}/api/v1/assets/lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `pawlaroid_session=${cookie}` },
    body: JSON.stringify({ cloudIds: [], localIds: [] }),
  })
  assert.equal(res.status, 403)
  assert.equal(((await res.json()) as { code: string }).code, 'device_token_required')
}))

test('500 IDs are fine and 501 get too_many_ids', () => withApp(async (_app, _deviceId, lookup) => {
  const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => `id-${index}`)
  assert.deepEqual(await found(await lookup({ cloudIds: ids(250), localIds: ids(250) })), [])
  const res = await lookup({ cloudIds: ids(250), localIds: ids(251) })
  assert.equal(res.status, 400)
  assert.equal(((await res.json()) as { code: string }).code, 'too_many_ids')
}))

test('a body without two lists of strings gets 400', () => withApp(async (_app, _deviceId, lookup) => {
  for (const body of [{}, { cloudIds: [] }, { localIds: [] }, { cloudIds: 'a', localIds: [] }, { cloudIds: [1], localIds: [] }, { cloudIds: [], localIds: [null] }]) {
    const res = await lookup(body)
    assert.equal(res.status, 400, JSON.stringify(body))
    assert.equal(((await res.json()) as { code?: string }).code, undefined)
  }
}))
