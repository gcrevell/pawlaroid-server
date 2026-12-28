import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import type { AssetFields } from '../server/api/asset-fields.ts'
import { openDatabase } from '../server/db/open-database.ts'
import { photoMetadata } from '../server/photos/photo-metadata.ts'
import { saveAsset } from '../server/photos/save-asset.ts'
import { photoXmp } from '../server/photos/xmp.ts'
import { addAssetFile, type AssetFileOptions } from './helpers/add-asset.ts'
import { addDevice } from './helpers/add-device.ts'

const alex = 1
const evening = Date.parse('2026-12-06T18:20:00-06:00')

const described: AssetFields = {
  cloudId: 'cloud-1', localId: 'local-1', originalFilename: 'IMG_1234.HEIC', mediaType: 'image', mediaSubtypes: 8,
  burstId: 'burst-1', burstSelection: 3, representsBurst: true, takenAt: evening, takenOffsetMinutes: -360,
  modifiedAt: evening + 1500, location: { latitude: 41.8781, longitude: -87.6298 },
  width: 4032, height: 3024, durationMs: 1500, favorite: true, hidden: false, files: [],
}

function xmpOf(t: TestContext, fields: Partial<AssetFields> = {}, files: AssetFileOptions[] = []): string {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0)`)
  const { id } = saveAsset(db, alex, addDevice(db, alex), { ...described, ...fields }, 0)
  for (const file of files) addAssetFile(db, id, file)
  return photoXmp(photoMetadata(db, id))
}

function valueOf(xmp: string, name: string): string | undefined {
  return new RegExp(`<${name}>(.*)</${name}>`).exec(xmp)?.[1]
}

test('a photo with every detail gives the expected file', (t) => {
  const xmp = xmpOf(t, {}, [{ originalFilename: 'IMG_1234.HEIC', size: 9, path: '1/2026/12/IMG_1234.HEIC', storedAt: evening }])
  assert.equal(xmp, `<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
        xmlns:exif="http://ns.adobe.com/exif/1.0/"
        xmlns:pawlaroid="https://github.com/gcrevell/pawlaroid-server/ns/1.0/">
      <exif:DateTimeOriginal>2026-12-06T18:20:00-06:00</exif:DateTimeOriginal>
      <exif:GPSLatitude>41,52.686N</exif:GPSLatitude>
      <exif:GPSLongitude>87,37.788W</exif:GPSLongitude>
      <pawlaroid:originalFilename>IMG_1234.HEIC</pawlaroid:originalFilename>
      <pawlaroid:takenAt>2026-12-06T18:20:00-06:00</pawlaroid:takenAt>
      <pawlaroid:latitude>41.8781</pawlaroid:latitude>
      <pawlaroid:longitude>-87.6298</pawlaroid:longitude>
      <pawlaroid:mediaType>image</pawlaroid:mediaType>
      <pawlaroid:mediaSubtypes>8</pawlaroid:mediaSubtypes>
      <pawlaroid:width>4032</pawlaroid:width>
      <pawlaroid:height>3024</pawlaroid:height>
      <pawlaroid:durationMs>1500</pawlaroid:durationMs>
      <pawlaroid:favorite>true</pawlaroid:favorite>
      <pawlaroid:hidden>false</pawlaroid:hidden>
      <pawlaroid:burstId>burst-1</pawlaroid:burstId>
      <pawlaroid:burstSelection>3</pawlaroid:burstSelection>
      <pawlaroid:representsBurst>true</pawlaroid:representsBurst>
      <pawlaroid:cloudId>cloud-1</pawlaroid:cloudId>
      <pawlaroid:localId>local-1</pawlaroid:localId>
      <pawlaroid:modifiedAt>2026-12-07T00:20:01.500Z</pawlaroid:modifiedAt>
      <pawlaroid:device>Alex’s iPhone</pawlaroid:device>
      <pawlaroid:files>
        <rdf:Seq>
          <rdf:li rdf:parseType="Resource">
            <pawlaroid:name>IMG_1234.HEIC</pawlaroid:name>
            <pawlaroid:type>photo</pawlaroid:type>
            <pawlaroid:originalFilename>IMG_1234.HEIC</pawlaroid:originalFilename>
            <pawlaroid:size>9</pawlaroid:size>
            <pawlaroid:sha256>${'01'.repeat(32)}</pawlaroid:sha256>
            <pawlaroid:storedAt>2026-12-07T00:20:00.000Z</pawlaroid:storedAt>
          </rdf:li>
        </rdf:Seq>
      </pawlaroid:files>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
`)
})

test('a photo with no date, location or burst leaves those fields out', (t) => {
  const xmp = xmpOf(t, { takenAt: null, takenOffsetMinutes: null, location: null, burstId: null })
  assert.doesNotMatch(xmp, /exif:\w+>|takenAt|latitude|longitude|burst/i)
})

test('the date keeps its offset, on both sides of midnight UTC', (t) => {
  const dates: [string, number, string][] = [
    ['2026-12-31T23:30:00-06:00', -360, '2026-12-31T23:30:00-06:00'],
    ['2027-01-01T01:15:00+05:45', 345, '2027-01-01T01:15:00+05:45'],
    ['2026-12-06T18:20:00.250Z', 0, '2026-12-06T18:20:00.250+00:00'],
  ]
  for (const [takenAt, takenOffsetMinutes, expected] of dates) {
    assert.equal(valueOf(xmpOf(t, { takenAt: Date.parse(takenAt), takenOffsetMinutes }), 'exif:DateTimeOriginal'), expected)
  }
})

test('a location is right in every quarter of the globe, at 0, 0, and just below a whole degree', (t) => {
  const locations: [number, number, string, string][] = [
    [41.8781, -87.6298, '41,52.686N', '87,37.788W'],
    [-33.8568, 151.2153, '33,51.408S', '151,12.918E'],
    [-22.9519, -43.2105, '22,57.114S', '43,12.63W'],
    [48.8584, 2.2945, '48,51.504N', '2,17.67E'],
    [0, 0, '0,0N', '0,0E'],
    [41.99999999999, -0.0000001, '42,0N', '0,0.000006W'],
  ]
  for (const [latitude, longitude, north, east] of locations) {
    const xmp = xmpOf(t, { location: { latitude, longitude } })
    assert.deepEqual([valueOf(xmp, 'exif:GPSLatitude'), valueOf(xmp, 'exif:GPSLongitude')], [north, east])
  }
})

test('text from the phone is escaped, without the characters XML refuses', (t) => {
  const xmp = xmpOf(t, { originalFilename: 'a & <b> "c" \'d\'\u0007\uFFFE 🐾\r.HEIC' })
  assert.equal(valueOf(xmp, 'pawlaroid:originalFilename'), 'a &amp; &lt;b&gt; "c" \'d\' 🐾&#13;.HEIC')
})

test('a yes or no from the phone is written either way', (t) => {
  const xmp = xmpOf(t, { favorite: false, hidden: true, representsBurst: false })
  assert.deepEqual(['favorite', 'hidden', 'representsBurst'].map((name) => valueOf(xmp, `pawlaroid:${name}`)), ['false', 'true', 'false'])
})

test("the stored files are listed in order, without ones that aren't stored or were removed", (t) => {
  const xmp = xmpOf(t, {}, [
    { path: '1/first.HEIC', storedAt: 1 },
    { path: '1/waiting.HEIC', type: 'alternatePhoto' },
    { path: '1/removed.HEIC', type: 'fullSizePhoto', storedAt: 1, removedAt: 2 },
    { path: '1/second.MOV', type: 'pairedVideo', storedAt: 1 },
  ])
  assert.deepEqual(xmp.match(/(?<=<pawlaroid:name>)[^<]+/g), ['first.HEIC', 'second.MOV'])
  assert.match(xmp, /<\/rdf:li>\n {10}<rdf:li /)
})
