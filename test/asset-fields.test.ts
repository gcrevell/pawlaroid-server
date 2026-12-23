import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { assetFields } from '../server/api/asset-fields.ts'
import { HttpError } from '../server/api/http-error.ts'

const sha256 = 'ab'.repeat(32)
const file = { type: 'photo', originalFilename: 'IMG_1234.HEIC', uti: 'public.heic', size: 2_500_000, sha256 }
const full = {
  cloudId: 'cloud-1',
  localId: 'local-1',
  originalFilename: 'IMG_1234.HEIC',
  mediaType: 'image',
  mediaSubtypes: 8,
  burstId: 'burst-1',
  burstSelection: 3,
  representsBurst: true,
  takenAt: '2026-12-06T18:20:00-06:00',
  modifiedAt: '2026-12-07T01:00:00.123456Z',
  location: { latitude: 44.97, longitude: -93.26 },
  width: 4032,
  height: 3024,
  durationMs: 1500,
  favorite: true,
  hidden: false,
  files: [file, { ...file, type: 'pairedVideo', originalFilename: 'IMG_1234.MOV', uti: 'com.apple.quicktime-movie', size: 9, sha256: 'cd'.repeat(32) }],
}

function rejects(changes: Record<string, unknown>, message: RegExp): void {
  assert.throws(() => assetFields({ ...full, ...changes }), (err) => err instanceof HttpError && err.status === 400 && message.test(err.message))
}

test('a full description comes back typed', () => {
  assert.deepEqual(assetFields(full), {
    ...full,
    takenAt: Date.UTC(2026, 11, 7, 0, 20),
    takenOffsetMinutes: -360,
    modifiedAt: Date.UTC(2026, 11, 7, 1, 0, 0, 123),
  })
})

test('a description with every optional field null comes back with nulls', () => {
  const nulls = { cloudId: null, burstId: null, takenAt: null, modifiedAt: null, location: null, width: null, height: null, durationMs: null }
  assert.deepEqual(assetFields({ ...full, ...nulls }), { ...full, ...nulls, takenOffsetMinutes: null })
})

test('a time keeps its offset, and its local date, on each side of midnight UTC', () => {
  for (const [sent, offsetMinutes, localDate] of [
    ['2026-12-06T23:30:00-06:00', -360, '2026-12-06'],
    ['2026-12-06T00:30:00+08:00', 480, '2026-12-06'],
    ['2026-12-06T12:00:00Z', 0, '2026-12-06'],
    ['2026-12-06T12:00:00-00:00', 0, '2026-12-06'],
    ['2026-12-06T05:45:00+05:45', 345, '2026-12-06'],
  ] as const) {
    const { takenAt, takenOffsetMinutes } = assetFields({ ...full, takenAt: sent })
    assert.equal(takenOffsetMinutes, offsetMinutes)
    assert.equal(new Date(takenAt! + takenOffsetMinutes * 60_000).toISOString().slice(0, 10), localDate)
  }
})

test('an offset with seconds, from before standard time, keeps the exact instant and a whole-minute offset', () => {
  const dublin = assetFields({ ...full, takenAt: '1912-12-17T15:34:39-00:25:21' })
  assert.equal(dublin.takenAt, Date.UTC(1912, 11, 17, 16))
  assert.equal(dublin.takenOffsetMinutes, -25)
  assert.equal(assetFields({ ...full, takenAt: '1912-12-17T15:34:39+00:00:20' }).takenOffsetMinutes, 0)
  rejects({ takenAt: '1912-12-17T15:34:39-00:25:60' }, /^Send takenAt/)
})

test('a fraction of one digit is a number of tenths', () => {
  assert.equal(assetFields({ ...full, takenAt: '2026-12-06T18:20:00.5Z' }).takenAt, Date.UTC(2026, 11, 6, 18, 20, 0, 500))
})

test('a sha256 in uppercase comes back in lowercase', () => {
  const [photo] = assetFields({ ...full, files: [{ ...file, sha256: 'AB'.repeat(16) + 'aB'.repeat(16) }] }).files
  assert.equal(photo.sha256, sha256)
})

test('a field that is missing or the wrong kind is a 400 that names it', () => {
  const bad: [string, unknown[], RegExp][] = [
    ['cloudId', [undefined, 7, ''], /^Send cloudId as a string that isn't empty, or null\.$/],
    ['burstId', [undefined, false, ''], /^Send burstId as/],
    ['localId', [undefined, null, '', 7], /^Send localId as a string that isn't empty\.$/],
    ['originalFilename', [undefined, null, ''], /^Send originalFilename as/],
    ['mediaType', [undefined, 'photo', 'IMAGE', 'constructor'], /^Send mediaType as image, video or audio\.$/],
    ['mediaSubtypes', [undefined, null, -1, 1.5, '8', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 1e300], /^Send mediaSubtypes as a whole number, 0 or more\.$/],
    ['burstSelection', [undefined, null, -1, 0.5], /^Send burstSelection as/],
    ['representsBurst', [undefined, null, 1, 'true'], /^Send representsBurst as true or false\.$/],
    ['favorite', [undefined, 0], /^Send favorite as/],
    ['hidden', [undefined, 'false'], /^Send hidden as/],
    ['width', [undefined, -1, 1.5, '4032', Number.MAX_SAFE_INTEGER + 1], /^Send width as a whole number, 0 or more, or null\.$/],
    ['height', [undefined, -1], /^Send height as/],
    ['durationMs', [undefined, -1], /^Send durationMs as/],
    ['takenAt', [undefined, 1796000000000, '', '2026-12-06', '2026-12-06T18:20:00', '2026-12-06T18:20Z', '2026-12-06 18:20:00Z', '2026-12-06t18:20:00z', '2026-12-06T18:20:00+0600', '2026-12-06T18:20:00+06', 'Dec 6, 2026 18:20:00 GMT', '+002026-12-06T18:20:00Z', '2026-12-06T18:20:00Z\n', '2026-02-30T12:00:00Z', '2026-02-29T12:00:00Z', '2026-13-01T00:00:00Z', '2026-00-10T00:00:00Z', '2026-12-00T00:00:00Z', '2026-12-32T00:00:00Z', '2026-12-06T24:00:00Z', '2026-12-06T12:60:00Z', '2026-12-06T12:00:60Z', '2026-12-06T12:00:00+24:00', '2026-12-06T12:00:00+06:60'], /^Send takenAt as an ISO 8601 time with an offset, like 2026-12-06T18:20:00-06:00, or null\.$/],
    ['modifiedAt', [undefined, '2026-12-06T18:20:00'], /^Send modifiedAt as/],
    ['location', [undefined, 'here', [44, -93]], /^Send location as/],
    ['files', [undefined, null, [], 'photo', {}], /^Send files as a list of one or more files\.$/],
  ]
  for (const [name, values, message] of bad) {
    for (const value of values) rejects({ [name]: value }, message)
  }
})

test('a leap day is a real date, and a leap day in a year that is not is not', () => {
  assert.equal(assetFields({ ...full, takenAt: '2028-02-29T12:00:00Z' }).takenAt, Date.UTC(2028, 1, 29, 12))
  rejects({ takenAt: '2100-02-29T12:00:00Z' }, /^Send takenAt/)
})

test('a location outside the globe is a 400 that names the coordinate', () => {
  for (const latitude of [90.1, -90.1, NaN, Infinity, '44', null, undefined]) {
    rejects({ location: { latitude, longitude: 0 } }, /^Send location\.latitude as a number from -90 to 90\.$/)
  }
  for (const longitude of [180.1, -180.1, NaN, -Infinity, '0', null, undefined]) {
    rejects({ location: { latitude: 0, longitude } }, /^Send location\.longitude as a number from -180 to 180\.$/)
  }
  assert.deepEqual(assetFields({ ...full, location: { latitude: -90, longitude: 180 } }).location, { latitude: -90, longitude: 180 })
})

test('a bad file is a 400 that names the file and the field', () => {
  const bad: [string, unknown[], RegExp][] = [
    ['type', [undefined, 'live', 'Photo', 'toString'], /^Send files\[1\]\.type as photo, video, pairedVideo, alternatePhoto, fullSizePhoto, fullSizeVideo, fullSizePairedVideo or adjustmentData\.$/],
    ['originalFilename', [undefined, ''], /^Send files\[1\]\.originalFilename as/],
    ['uti', [undefined, ''], /^Send files\[1\]\.uti as/],
    ['size', [undefined, 0, -1, 1.5, '9', Number.MAX_SAFE_INTEGER + 1], /^Send files\[1\]\.size as a whole number above 0\.$/],
    ['sha256', [undefined, '', 'ab'.repeat(31), 'ab'.repeat(33), 'zz'.repeat(32), `${sha256}\n`, ` ${sha256}`, 7], /^Send files\[1\]\.sha256 as 64 hexadecimal digits\.$/],
  ]
  for (const [name, values, message] of bad) {
    for (const value of values) rejects({ files: [file, { ...file, [name]: value }] }, message)
  }
  rejects({ files: [file, 'photo'] }, /^Send files\[1\] as an object with type, originalFilename, uti, size, sha256\.$/)
  rejects({ files: [file, null] }, /^Send files\[1\] as an object/)
})

test('a file listed twice is a 400, even when the hashes differ in case', () => {
  const twice = /^A file with the same type and sha256 is listed twice in files\.$/
  rejects({ files: [file, { ...file }] }, twice)
  rejects({ files: [file, { ...file, sha256: sha256.toUpperCase() }] }, twice)
  assert.equal(assetFields({ ...full, files: [file, { ...file, sha256: 'cd'.repeat(32) }, { ...file, type: 'video' }] }).files.length, 3)
})
