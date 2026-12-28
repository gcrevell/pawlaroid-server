import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import type { AssetFields } from '../server/api/asset-fields.ts'
import { openDatabase } from '../server/db/open-database.ts'
import { mergeJson, photoJson } from '../server/photos/metadata-json.ts'
import { photoMetadata } from '../server/photos/photo-metadata.ts'
import { saveAsset } from '../server/photos/save-asset.ts'
import { addAssetFile } from './helpers/add-asset.ts'
import { addDevice } from './helpers/add-device.ts'

const evening = Date.parse('2026-12-06T18:20:00-06:00')

const described: AssetFields = {
  cloudId: 'cloud-1', localId: 'local-1', originalFilename: 'IMG_1234.HEIC', mediaType: 'image', mediaSubtypes: 8,
  burstId: 'burst-1', burstSelection: 3, representsBurst: true, takenAt: evening, takenOffsetMinutes: -360,
  modifiedAt: evening + 1500, location: { latitude: 41.8781, longitude: -87.6298 },
  width: 4032, height: 3024, durationMs: 1500, favorite: true, hidden: false, files: [],
}

const sparse: Partial<AssetFields> = {
  cloudId: null, burstId: null, burstSelection: 0, representsBurst: false, takenAt: null, takenOffsetMinutes: null,
  modifiedAt: null, location: null, width: null, height: null, durationMs: null,
}

function metadataOf(t: TestContext, fields: Partial<AssetFields> = {}) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0)`)
  const { id } = saveAsset(db, 1, addDevice(db, 1), { ...described, ...fields }, 0)
  addAssetFile(db, id, { originalFilename: 'IMG_1234.HEIC', size: 9, path: '1/2026/12/IMG_1234.HEIC', storedAt: evening })
  const { device, ...metadata } = photoMetadata(db, id)
  assert.equal(typeof device, 'string')
  return metadata
}

const files = `"files": [
    {
      "name": "IMG_1234.HEIC",
      "type": "photo",
      "originalFilename": "IMG_1234.HEIC",
      "size": 9,
      "sha256": "${'01'.repeat(32)}",
      "storedAt": "2026-12-07T00:20:00.000Z"
    }
  ]`

test('a photo with every detail gives the expected file', (t) => {
  assert.equal(photoJson(metadataOf(t)), `{
  "originalFilename": "IMG_1234.HEIC",
  "takenAt": "2026-12-06T18:20:00-06:00",
  "location": {
    "latitude": 41.8781,
    "longitude": -87.6298
  },
  "mediaType": "image",
  "mediaSubtypes": 8,
  "width": 4032,
  "height": 3024,
  "durationMs": 1500,
  "favorite": true,
  "hidden": false,
  "burstId": "burst-1",
  "burstSelection": 3,
  "representsBurst": true,
  "cloudId": "cloud-1",
  "localId": "local-1",
  "modifiedAt": "2026-12-07T00:20:01.500Z",
  ${files}
}
`)
})

const sparseJson = `{
  "originalFilename": "IMG_1234.HEIC",
  "mediaType": "image",
  "mediaSubtypes": 8,
  "favorite": true,
  "hidden": false,
  "localId": "local-1",
  ${files}
}
`

test('a detail with no value is left out, and an update removes its old value', (t) => {
  const metadata = metadataOf(t, sparse)
  assert.equal(photoJson(metadata), sparseJson)
  assert.equal(mergeJson(photoJson(metadataOf(t)), metadata)?.text, sparseJson)
})

test("another app's keys survive an update, down to the digits of a number", (t) => {
  const metadata = metadataOf(t, sparse)
  const others = `"title": "Tea",
  "id": 12345678901234567890,
  "rating": 5.0,
  "album": {
    "ids": [
      98765432109876543210
    ],
    "favorite": null
  },
  "__proto__": 1`
  const expected = sparseJson.replace(/\n\}\n$/, `,\n  ${others}\n}\n`)
  assert.equal(mergeJson(`{ "favorite": false, ${others} }`, metadata)?.text, expected)
  assert.equal(mergeJson(expected, metadata)?.text, expected)
})

test("anything that isn't a JSON object is refused", (t) => {
  const metadata = metadataOf(t)
  for (const text of ['', 'my notes', '[{ "SourceFile": "IMG_1234.HEIC" }]', '{ "title": "Tea"', '"text"', '12345678901234567890', 'null']) {
    assert.equal(mergeJson(text, metadata), undefined, text)
  }
})
