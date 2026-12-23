import { strict as assert } from 'node:assert'
import type { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import type { AssetFields } from '../server/api/asset-fields.ts'
import { openDatabase } from '../server/db/open-database.ts'
import { saveAsset } from '../server/photos/save-asset.ts'
import { addAsset } from './helpers/add-asset.ts'
import { addDevice } from './helpers/add-device.ts'

const alex = 1
const sam = 2

const described: AssetFields = {
  cloudId: 'cloud-1',
  localId: 'local-1',
  originalFilename: 'IMG_1234.HEIC',
  mediaType: 'image',
  mediaSubtypes: 8,
  burstId: 'burst-1',
  burstSelection: 3,
  representsBurst: true,
  takenAt: 1000,
  takenOffsetMinutes: -360,
  modifiedAt: 2000,
  location: { latitude: 44.97, longitude: -93.26 },
  width: 4032,
  height: 3024,
  durationMs: 1500,
  favorite: true,
  hidden: false,
  files: [{ type: 'photo', originalFilename: 'IMG_1234.HEIC', uti: 'public.heic', size: 9, sha256: 'ab'.repeat(32) }],
}

const describedRow = {
  cloud_id: 'cloud-1',
  local_id: 'local-1',
  original_filename: 'IMG_1234.HEIC',
  media_type: 'image',
  media_subtypes: 8,
  burst_id: 'burst-1',
  burst_selection: 3,
  represents_burst: 1,
  taken_at: 1000,
  taken_offset_minutes: -360,
  modified_at: 2000,
  latitude: 44.97,
  longitude: -93.26,
  width: 4032,
  height: 3024,
  duration_ms: 1500,
  favorite: 1,
  hidden: 0,
  path_base: null,
}

function databaseWithDevices(t: TestContext) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0), (${sam}, 'sam', 0)`)
  return { db, phone: addDevice(db, alex), tablet: addDevice(db, alex), samsPhone: addDevice(db, sam) }
}

function assetRow(db: DatabaseSync, id: number) {
  return { ...db.prepare('SELECT * FROM assets WHERE id = ?').get(id) }
}

function assetCount(db: DatabaseSync): unknown {
  return db.prepare('SELECT count(*) AS n FROM assets').get()?.n
}

test('a new asset is saved with its device and every detail', (t) => {
  const { db, phone } = databaseWithDevices(t)
  const { id, isNew } = saveAsset(db, alex, phone, described, 5000)
  assert.equal(isNew, true)
  assert.deepEqual(assetRow(db, id), { ...describedRow, id, user_id: alex, device_id: phone, created_at: 5000, updated_at: 5000 })
})

test('the same cloud ID from a second device updates every detail, and keeps the first device and its local ID', (t) => {
  const { db, phone, tablet } = databaseWithDevices(t)
  const id = addAsset(db, alex, { deviceId: phone, cloudId: 'cloud-1', localId: 'phone-local', originalFilename: 'old.mov', mediaType: 'video', pathBase: '1/2026/12/old' })
  assert.deepEqual(saveAsset(db, alex, tablet, described, 5000), { id, isNew: false, isNewer: false, isOlder: false })
  assert.deepEqual(assetRow(db, id), { ...describedRow, id, user_id: alex, device_id: phone, local_id: 'phone-local', path_base: '1/2026/12/old', created_at: 0, updated_at: 5000 })

  saveAsset(db, alex, tablet, { ...described, location: null, favorite: false, hidden: true }, 6000)
  const { latitude, longitude, favorite, hidden } = assetRow(db, id)
  assert.deepEqual({ latitude, longitude, favorite, hidden }, { latitude: null, longitude: null, favorite: 0, hidden: 1 })
})

test('a local ID finds its asset again without a cloud ID, and gives it the cloud ID that arrives later', (t) => {
  const { db, phone } = databaseWithDevices(t)
  const { id } = saveAsset(db, alex, phone, { ...described, cloudId: null }, 5000)
  assert.deepEqual(saveAsset(db, alex, phone, { ...described, cloudId: null }, 6000), { id, isNew: false, isNewer: false, isOlder: false })
  assert.equal(assetRow(db, id).cloud_id, null)
  assert.deepEqual(saveAsset(db, alex, phone, described, 7000), { id, isNew: false, isNewer: false, isOlder: false })
  assert.equal(assetRow(db, id).cloud_id, 'cloud-1')
  assert.equal(assetCount(db), 1)
})

test('when a cloud ID and a local ID match different assets, the cloud ID wins and the other is left alone', (t) => {
  const { db, phone, tablet } = databaseWithDevices(t)
  const byLocalId = addAsset(db, alex, { deviceId: phone, localId: 'local-1' })
  const byCloudId = addAsset(db, alex, { deviceId: tablet, cloudId: 'cloud-1' })
  const before = assetRow(db, byLocalId)
  assert.deepEqual(saveAsset(db, alex, phone, described, 5000), { id: byCloudId, isNew: false, isNewer: false, isOlder: false })
  assert.deepEqual(assetRow(db, byLocalId), before)
})

test('an older description changes no details, but still gives the asset a cloud ID it lacks', (t) => {
  const { db, phone } = databaseWithDevices(t)
  const { id } = saveAsset(db, alex, phone, { ...described, cloudId: null }, 5000)
  const before = assetRow(db, id)
  const older = { ...described, modifiedAt: 1000, originalFilename: 'old.HEIC', takenAt: 500, width: 1, favorite: false, hidden: true }
  saveAsset(db, alex, phone, { ...older, cloudId: null }, 6000)
  assert.deepEqual(assetRow(db, id), before)
  for (const now of [7000, 8000]) {
    assert.deepEqual(saveAsset(db, alex, phone, older, now), { id, isNew: false, isNewer: false, isOlder: true })
    assert.deepEqual(assetRow(db, id), { ...before, cloud_id: 'cloud-1' })
  }
})

test('a description without a time is neither newer nor older, and leaves the last known time in place', (t) => {
  const { db, phone } = databaseWithDevices(t)
  const { id } = saveAsset(db, alex, phone, { ...described, modifiedAt: null }, 5000)
  const steps = [
    { modifiedAt: 2000, isNewer: false, isOlder: false, kept: 2000 },
    { modifiedAt: 3000, isNewer: true, isOlder: false, kept: 3000 },
    { modifiedAt: 3000, isNewer: false, isOlder: false, kept: 3000 },
    { modifiedAt: null, isNewer: false, isOlder: false, kept: 3000 },
    { modifiedAt: 2000, isNewer: false, isOlder: true, kept: 3000 },
  ]
  for (const [index, { modifiedAt, isNewer, isOlder, kept }] of steps.entries()) {
    assert.deepEqual(saveAsset(db, alex, phone, { ...described, modifiedAt, width: index }, 6000), { id, isNew: false, isNewer, isOlder })
    assert.equal(assetRow(db, id).modified_at, kept)
    assert.equal(assetRow(db, id).width, isOlder ? index - 1 : index)
  }
})

test('a local ID does not find an asset that has a cloud ID', (t) => {
  const { db, phone } = databaseWithDevices(t)
  const id = addAsset(db, alex, { deviceId: phone, cloudId: 'cloud-1', localId: 'local-1' })
  const before = assetRow(db, id)
  assert.equal(saveAsset(db, alex, phone, { ...described, cloudId: 'cloud-2' }, 5000).isNew, true)
  assert.equal(saveAsset(db, alex, phone, { ...described, cloudId: null }, 5000).isNew, true)
  assert.deepEqual(assetRow(db, id), before)
})

test('two accounts with the same cloud ID get an asset each', (t) => {
  const { db, phone, samsPhone } = databaseWithDevices(t)
  const first = saveAsset(db, alex, phone, described, 5000)
  const before = assetRow(db, first.id)
  const second = saveAsset(db, sam, samsPhone, { ...described, favorite: false }, 6000)
  assert.equal(second.isNew, true)
  assert.equal(assetRow(db, second.id).user_id, sam)
  assert.deepEqual(assetRow(db, first.id), before)
})

test('the same local ID on another device is another asset', (t) => {
  const { db, phone, tablet, samsPhone } = databaseWithDevices(t)
  const noCloudId = { ...described, cloudId: null }
  saveAsset(db, alex, phone, noCloudId, 5000)
  assert.equal(saveAsset(db, alex, tablet, noCloudId, 5000).isNew, true)
  assert.equal(saveAsset(db, sam, samsPhone, noCloudId, 5000).isNew, true)
})
