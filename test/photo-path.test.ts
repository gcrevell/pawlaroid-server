import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { filePath, fillTemplate, numbered, type PathAsset } from '../server/photos/photo-path.ts'
import { settingDefinitions } from '../server/settings/setting-definitions.ts'

const defaultTemplate = settingDefinitions.photoPath.default
const asset = {
  id: 5821,
  originalFilename: 'IMG_1234.HEIC',
  takenAt: Date.parse('2026-12-06T18:20:00-06:00'),
  takenOffsetMinutes: -360,
  createdAt: Date.parse('2027-02-03T04:05:06Z'),
}
const user = { id: 1, username: 'alex' }

const fill = (template: string, changes: Partial<PathAsset> = {}, username = 'alex') =>
  fillTemplate(template, { ...asset, ...changes }, { ...user, username })

test('a template is filled in with the photo and its account', () => {
  assert.equal(fill(defaultTemplate), '1/2026/12/IMG_1234')
  assert.equal(fill('{USER_ID}-{USER_NAME}/{YYYY}-{MM}-{DD}/My {FILENAME} {ASSET_ID}'), '1-alex/2026-12-06/My IMG_1234 5821')
})

test('the date is the one where the photo was taken', () => {
  const newYear = { takenAt: Date.parse('2026-12-31T23:30:00-06:00') }
  assert.equal(fill('{YYYY}/{MM}/{DD}', newYear), '2026/12/31')
  assert.equal(fill('{YYYY}/{MM}/{DD}', { ...newYear, takenOffsetMinutes: null }), '2027/01/01')
})

test('a photo with no date uses the day the server first heard about it', () => {
  assert.equal(fill('{YYYY}/{MM}/{DD}', { takenAt: null, takenOffsetMinutes: null }), '2027/02/03')
})

test('a filename is cleaned', () => {
  const names: [string, string][] = [
    ['../../etc/passwd', '1/....etcpasswd'],
    ['📷🐶.HEIC', '1/_'],
    ['IMG_1234', '1/IMG_1234'],
    ['a.b.jpg', '1/a.b'],
    ['$&{ASSET_ID}.jpg', '1/ASSET_ID'],
  ]
  for (const [originalFilename, path] of names) assert.equal(fill('{USER_ID}/{FILENAME}', { originalFilename }), path)
})

test('a name loses the periods and spaces at its end, and becomes _ when nothing is left', () => {
  assert.equal(fill('{USER_NAME}/{FILENAME}', { originalFilename: '.. ..jpg' }, '...'), '_/_')
  assert.equal(fill('{USER_NAME}/Photos Inc. /{FILENAME}', {}, 'alex.'), 'alex/Photos Inc/IMG_1234')
})

test('a path never starts in the incoming folder', () => {
  assert.equal(fill('{USER_NAME}/{FILENAME}', {}, '.incoming'), '_.incoming/IMG_1234')
  assert.equal(fill('{USER_NAME}/{FILENAME}', {}, '.Incoming.'), '_.Incoming/IMG_1234')
  assert.equal(fill('.{USER_NAME}/{FILENAME}', {}, 'incoming'), '_.incoming/IMG_1234')
  assert.equal(fill('{USER_ID}/{USER_NAME}/{FILENAME}', {}, '.incoming'), '1/.incoming/IMG_1234')
})

test('a long name is shortened, with room for what comes after it', () => {
  const base = fill('{FILENAME}{FILENAME}/{FILENAME}', { originalFilename: `${'a'.repeat(199)}.${'b'.repeat(99)}.jpeg` })
  const path = filePath(numbered(base, 123), { type: 'fullSizePhoto', originalFilename: 'FullSizeRender.jpeg', uti: 'public.jpeg' }, 123)
  assert.equal(path, `${'a'.repeat(199)}/${'a'.repeat(199)}-123_edited-123.jpeg`)
  assert.ok(path.split('/').every((name) => name.length <= 255))
})

test('each file of an edited Live Photo gets its own name', () => {
  const files = [
    ['photo', 'IMG_1234.HEIC', 'public.heic', 'IMG_1234.HEIC', 'IMG_1234-2.HEIC'],
    ['pairedVideo', 'IMG_1234.MOV', 'com.apple.quicktime-movie', 'IMG_1234.MOV', 'IMG_1234-2.MOV'],
    ['fullSizePhoto', 'FullSizeRender.heic', 'public.heic', 'IMG_1234_edited.heic', 'IMG_1234_edited-2.heic'],
    ['fullSizePairedVideo', 'FullSizeRender.mov', 'com.apple.quicktime-movie', 'IMG_1234_edited.mov', 'IMG_1234_edited-2.mov'],
    ['adjustmentData', 'Adjustments.plist', 'com.apple.property-list', 'IMG_1234.AAE', 'IMG_1234_edited-2.AAE'],
  ] as const
  for (const [type, originalFilename, uti, first, second] of files) {
    assert.equal(filePath('IMG_1234', { type, originalFilename, uti }), first)
    assert.equal(filePath('IMG_1234', { type, originalFilename, uti }, 2), second)
  }
})

test('an edited video and a RAW are named like the original', () => {
  assert.equal(filePath('IMG_1', { type: 'fullSizeVideo', originalFilename: 'FullSizeRender.mp4', uti: 'public.mpeg-4' }), 'IMG_1_edited.mp4')
  assert.equal(filePath('IMG_1', { type: 'alternatePhoto', originalFilename: 'IMG_1.DNG', uti: 'com.adobe.raw-image' }), 'IMG_1.DNG')
})

test('less common formats keep their extension, or get it from the UTI', () => {
  const formats = [
    ['GIF', 'com.compuserve.gif', 'gif'],
    ['webp', 'org.webmproject.webp', 'webp'],
    ['avif', 'public.avif', 'avif'],
    ['HEIF', 'public.heif', 'heif'],
    ['TIF', 'public.tiff', 'tiff'],
    ['tiff', 'public.tiff', 'tiff'],
    ['M4V', 'com.apple.m4v-video', 'm4v'],
  ] as const
  for (const [extension, uti, fallback] of formats) {
    const type = extension === 'M4V' ? 'video' : 'photo'
    assert.equal(filePath('a', { type, originalFilename: `a.${extension}`, uti }), `a.${extension}`)
    assert.equal(filePath('a', { type, originalFilename: 'a', uti }), `a.${fallback}`)
  }
})

test('an unknown extension falls back to the UTI, then to bin', () => {
  const pathOf = (originalFilename: string, uti: string) => filePath('a', { type: 'photo', originalFilename, uti })
  assert.equal(pathOf('a.exe', 'public.jpeg'), 'a.jpg')
  assert.equal(pathOf('a', 'com.adobe.raw-image'), 'a.dng')
  assert.equal(pathOf('a.exe', 'com.example.unknown'), 'a.bin')
  assert.equal(pathOf('a.jpg/../../b', 'constructor'), 'a.bin')
})
