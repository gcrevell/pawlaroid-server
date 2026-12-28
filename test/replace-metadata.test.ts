import { strict as assert } from 'node:assert'
import { chmodSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { catchUpMetadata } from '../server/photos/catch-up-metadata.ts'
import { addedToXmp } from '../server/photos/merge-xmp.ts'
import type { SettingKey } from '../server/settings/setting-definitions.ts'
import { logOf, onRename, sentFile, startPhotoServer } from './helpers/photo-server.ts'

const photo = sentFile('photo', 'original')
const edit = sentFile('fullSizePhoto', 'edit')
const video = sentFile('pairedVideo', 'video', 'IMG_1234.MOV')
const livePhoto = [photo, edit, video]

const month = '1/2026/12/'
const shared = `${month}IMG_1234.xmp`
const ownFiles = ['IMG_1234.HEIC.xmp', 'IMG_1234.MOV.xmp', 'IMG_1234_edited.HEIC.xmp'].map((name) => month + name)
const [ofPhoto, ofVideo] = ownFiles

const tea = '<dc:description xmlns:dc="http://purl.org/dc/elements/1.1/">Tea</dc:description>'
const coffee = tea.replace('Tea', 'Coffee')

async function setUp(t: TestContext) {
  const server = await startPhotoServer(t)
  const { db, photosDir, save, files, read, write } = server
  const log = logOf(t)
  const change = async (key: SettingKey, value: string) => {
    save(key, value)
    await catchUpMetadata(db, photosDir)
  }
  const add = (path: string, details: string) => write(path, read(path).replace('</rdf:Description>', `${details}</rdf:Description>`))
  const metadata = () => files().filter((path) => /\.(xmp|json)$/.test(path))
  return { ...server, log, change, add, metadata }
}

test('a change of scope leaves only the new files, with what another app added', async (t) => {
  const { store, read, log, change, add, metadata } = await setUp(t)
  await store(livePhoto)
  add(shared, tea)
  await change('metadataScope', 'file')
  assert.deepEqual(metadata(), ownFiles)
  for (const path of ownFiles) assert.match(read(path), />Tea</)
  assert.equal(read(ofVideo).match(/<pawlaroid:name>/g)?.length, 1)
  await change('metadataScope', 'photo')
  assert.deepEqual(metadata(), [shared])
  assert.match(read(shared), />Tea</)
  assert.equal(read(shared).match(/<pawlaroid:name>/g)?.length, 3)
  assert.deepEqual(log, [])
})

test("what another app added to a Live Photo's video only stays in its old file, which is no longer updated", async (t) => {
  const { store, describe, read, log, change, add, metadata } = await setUp(t)
  await change('metadataScope', 'file')
  await store(livePhoto)
  add(ofPhoto, tea)
  add(ofVideo, coffee)
  await change('metadataScope', 'photo')
  assert.deepEqual(metadata(), [ofVideo, shared].sort())
  assert.match(read(shared), />Tea</)
  assert.equal(log.length, 1)
  assert.match(log[0], /^Kept .*IMG_1234\.MOV\.xmp, because another app added or changed details/)

  const before = read(ofVideo)
  await describe(livePhoto, { favorite: true })
  assert.equal(read(ofVideo), before)
  assert.equal(log.length, 1)
})

test('a kept file is updated again after a change back, its date too', async (t) => {
  const { store, describe, read, change, add, metadata } = await setUp(t)
  await change('metadataScope', 'file')
  await store(livePhoto)
  add(ofVideo, coffee)
  await change('metadataScope', 'photo')
  await describe(livePhoto, { favorite: true, takenAt: '2026-12-09T10:00:00Z' })
  await change('metadataScope', 'file')
  assert.deepEqual(metadata(), ownFiles)
  assert.match(read(ofVideo), />Coffee<[^]*<exif:DateTimeOriginal>2026-12-09T10:00:00\+00:00<[^]*favorite>true</)
  assert.equal(read(ofVideo).match(/<exif:DateTimeOriginal>/g)?.length, 1)
  assert.doesNotMatch(read(ofPhoto), /Coffee/)
})

test("without the original, the shared file starts from the edit's", async (t) => {
  const { save, store, read, change, add, metadata } = await setUp(t)
  save('edits', 'edit')
  await change('metadataScope', 'file')
  await store(livePhoto)
  assert.deepEqual(metadata(), ownFiles.slice(1))
  add(ownFiles[2], tea)
  await change('metadataScope', 'photo')
  assert.deepEqual(metadata(), [shared])
  assert.match(read(shared), />Tea</)
})

test('a change of format deletes a file only Pawlaroid wrote, and keeps one with a rating or another date', async (t) => {
  const { store, read, write, log, change, add, metadata } = await setUp(t)
  const names = ['IMG_1', 'IMG_2', 'IMG_3'].map((name) => month + name)
  for (const [index] of names.entries()) await store([sentFile('photo', `photo ${index}`)], { originalFilename: `IMG_${index + 1}.HEIC` }, index + 1)
  add(`${names[1]}.xmp`, '<xmp:Rating xmlns:xmp="http://ns.adobe.com/xap/1.0/">4</xmp:Rating>')
  write(`${names[2]}.xmp`, read(`${names[2]}.xmp`).replace('<exif:DateTimeOriginal>2026-12-06', '<exif:DateTimeOriginal>2020-01-01'))
  await change('metadataFormat', 'json')
  assert.deepEqual(metadata(), [`${names[0]}.json`, `${names[1]}.json`, `${names[1]}.xmp`, `${names[2]}.json`, `${names[2]}.xmp`])
  assert.equal(log.length, 2)

  write(`${names[0]}.json`, read(`${names[0]}.json`).replace('{', '{ "title": "Tea",'))
  await change('metadataFormat', 'xmp')
  assert.deepEqual(metadata(), [`${names[0]}.json`, ...names.map((name) => `${name}.xmp`)])
  assert.equal(log.length, 3)
  assert.match(read(`${names[2]}.xmp`), /<exif:DateTimeOriginal>2020-01-01/)
})

test('a file another app already made at the new name keeps its own details, and so does the old one', async (t) => {
  const { store, read, write, change, add, metadata } = await setUp(t)
  await store([photo])
  write(ofPhoto, read(shared).replace(/<pawlaroid:[^]*<\/pawlaroid:files>/, coffee))
  add(shared, tea)
  await change('metadataScope', 'file')
  assert.deepEqual(metadata(), [ofPhoto, shared])
  assert.match(read(ofPhoto), />Coffee</)
  assert.doesNotMatch(read(ofPhoto), /Tea/)
  assert.match(read(shared), />Tea</)
})

test('an old file stays if only some of the new ones have what another app added', async (t) => {
  const { store, read, write, change, add, metadata } = await setUp(t)
  await store(livePhoto)
  write(ofVideo, read(shared))
  add(shared, tea)
  await change('metadataScope', 'file')
  assert.deepEqual(metadata(), [...ownFiles, shared].sort())
  assert.match(read(ofPhoto), />Tea</)
  assert.doesNotMatch(read(ofVideo), /Tea/)
})

test('a date or location that another app removed stays removed, or stays in the old file', async (t) => {
  const { store, read, write, log, change, metadata } = await setUp(t)
  const without = (path: string, field: string) => write(path, read(path).replaceAll(new RegExp(`<exif:${field}.*`, 'g'), ''))
  await store(livePhoto, { location: { latitude: 41.8781, longitude: -87.6298 } })
  without(shared, 'GPS')
  await change('metadataScope', 'file')
  assert.deepEqual(metadata(), ownFiles)
  for (const path of ownFiles) assert.doesNotMatch(read(path), /exif:GPS/)

  without(ofVideo, 'Date')
  await change('metadataScope', 'photo')
  assert.deepEqual(metadata(), [ofVideo, shared].sort())
  assert.match(read(shared), /exif:Date/)
  assert.doesNotMatch(read(shared), /exif:GPS/)
  await change('metadataFormat', 'json')
  assert.deepEqual(metadata(), [ofVideo, `${month}IMG_1234.json`, shared].sort())
  assert.equal(log.length, 2)
})

test('the shared file starts from the newest edit, and an old file that is gone already is no problem', async (t) => {
  const { photosDir, save, store, read, log, change, add, metadata } = await setUp(t)
  save('edits', 'edit')
  await change('metadataScope', 'file')
  await store([photo, edit], { modifiedAt: '2026-12-07T00:00:00Z' })
  await store([sentFile('fullSizePhoto', 'edit 2')], { modifiedAt: '2026-12-08T00:00:00Z' })
  const [newest, oldest] = metadata()
  assert.match(newest, /_edited-2\.HEIC\.xmp$/)
  add(newest, tea)
  rmSync(join(photosDir, oldest))
  await change('metadataScope', 'photo')
  assert.deepEqual(metadata(), [shared])
  assert.match(read(shared), />Tea</)
  assert.deepEqual(log, [])
})

test('a first write that was cut short is replaced after a change back, and the date still follows the phone', async (t) => {
  const { db, photosDir, save, store, describe, read, metadata } = await setUp(t)
  await store([photo])
  save('metadataScope', 'file')
  db.exec(`CREATE TRIGGER cut_short BEFORE UPDATE ON metadata_files WHEN length(NEW.content_sha256) = 32 BEGIN SELECT RAISE(ABORT, 'cut short'); END`)
  await describe([photo])
  assert.deepEqual(metadata(), [ofPhoto, shared])
  db.exec('DROP TRIGGER cut_short')
  rmSync(join(photosDir, shared))
  save('metadataScope', 'photo')
  for (const day of ['2026-12-09', '2026-12-10']) {
    await describe([photo], { takenAt: `${day}T10:00:00Z` })
    assert.deepEqual(metadata(), [shared])
    assert.match(read(shared), new RegExp(`<exif:DateTimeOriginal>${day}`))
  }
})

test("a file another app made where Pawlaroid never wrote one isn't deleted with its edit", async (t) => {
  const { db, save, store, put, describe, read, write, metadata } = await setUp(t)
  save('keepOlderEdits', false)
  save('metadataScope', 'file')
  const ofEdit = ownFiles[2]
  const theirs = '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/>'
  let isTheirsFirst = false
  onRename(t, (to) => {
    if (!to.endsWith('_edited.HEIC.xmp') && !to.endsWith('_edited-2.HEIC.xmp')) return
    if (isTheirsFirst) assert.equal(read(ofEdit), theirs)
    throw new Error('not now')
  })
  await store([photo, edit], { modifiedAt: '2026-12-07T00:00:00Z' })
  assert.deepEqual(metadata(), [ofPhoto])
  assert.deepEqual({ ...db.prepare('SELECT content_sha256, written_taken_at FROM metadata_files WHERE path = ?').get(ofEdit) }, { content_sha256: null, written_taken_at: null })
  write(ofEdit, theirs)
  isTheirsFirst = true
  // Pawlaroid tries to add to it, and fails again.
  await describe([photo, edit], { modifiedAt: '2026-12-07T00:00:00Z', favorite: true })
  await describe([photo], { modifiedAt: '2026-12-08T00:00:00Z' })
  assert.equal(read(ofEdit), theirs)
  assert.equal(await put(1, photo), 200)
})

test("a file that couldn't be updated is still deleted with its edit", async (t) => {
  const { save, store, describe, metadata } = await setUp(t)
  save('keepOlderEdits', false)
  save('metadataScope', 'file')
  await store([photo, edit], { modifiedAt: '2026-12-07T00:00:00Z' })
  onRename(t, (to) => {
    if (to.endsWith('_edited.HEIC.xmp')) throw new Error('not now')
  })
  await describe([photo, edit], { modifiedAt: '2026-12-07T00:00:00Z', favorite: true })
  assert.deepEqual(metadata(), [ofPhoto, ownFiles[2]])
  await describe([photo], { modifiedAt: '2026-12-08T00:00:00Z' })
  assert.deepEqual(metadata(), [ofPhoto])
})

test("an old file stays while a new one can't be written",async (t) => {
  const { store, read, write, change, metadata } = await setUp(t)
  await store(livePhoto)
  const before = read(shared)
  write(ofVideo, 'my notes')
  await change('metadataScope', 'file')
  assert.deepEqual(metadata(), [...ownFiles, shared].sort())
  assert.equal(read(shared), before)
})

test('turning metadata files off and on again deletes nothing', async (t) => {
  const { store, read, log, change, add, metadata } = await setUp(t)
  await store(livePhoto)
  add(shared, tea)
  await change('metadataFormat', 'off')
  assert.deepEqual(metadata(), [shared])
  await change('metadataFormat', 'xmp')
  assert.deepEqual(metadata(), [shared])
  assert.match(read(shared), />Tea</)
  assert.deepEqual(log, [])
})

test("an old file that wasn't deleted yet is deleted the next time", { skip: process.getuid?.() === 0 && 'root can delete anywhere' }, async (t) => {
  const { db, photosDir, save, store, describe, read, write, log, metadata } = await setUp(t)
  await store([photo])
  const old = read(shared)
  save('metadataScope', 'file')
  await describe([photo])
  assert.deepEqual(metadata(), [ofPhoto])

  // As if Pawlaroid stopped just before it deleted the old file.
  write(shared, old)
  db.prepare(`INSERT INTO metadata_files (asset_id, path, content_sha256) VALUES (1, ?, x'00')`).run(shared)
  chmodSync(join(photosDir, month), 0o500)
  await catchUpMetadata(db, photosDir)
  chmodSync(join(photosDir, month), 0o700)
  assert.match(log.join(''), /^Couldn't replace an old metadata file of photo 1\. .*IMG_1234\.xmp/)
  assert.deepEqual(metadata(), [ofPhoto, shared])
  await catchUpMetadata(db, photosDir)
  assert.deepEqual(metadata(), [ofPhoto])
  assert.equal(db.prepare('SELECT count(*) AS n FROM metadata_files').get()?.n, 1)
})

test('the same details count as the same however they are written, and any difference counts', () => {
  const metadata = {
    originalFilename: 'IMG_1234.HEIC', mediaType: 'image' as const, mediaSubtypes: 0, favorite: false, hidden: false, localId: 'local-1', files: [],
  }
  const added = (fields: string, attributes = '', around = '') => addedToXmp(`<x:xmpmeta xmlns:x="adobe:ns:meta/">
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:other="http://purl.org/dc/elements/1.1/">
      <rdf:Description rdf:about=""${attributes}>${fields}</rdf:Description>
    </rdf:RDF>
    ${around}</x:xmpmeta>`, metadata, {})
  const list = (...items: string[]) => `<dc:subject><rdf:Bag>${items.map((item) => `<rdf:li>${item}</rdf:li>`).join('\n  ')}</rdf:Bag></dc:subject>`
  assert.deepEqual(added(''), [])
  assert.deepEqual(added('</rdf:Description><rdf:Description about="">'), [])
  assert.deepEqual(added('<dc:title>Tea</dc:title>'), added('', ' other:title="Tea"'))
  assert.deepEqual(added(list('a', 'b')), added(list('a', 'b').replaceAll('dc:', 'other:').replaceAll('\n  ', '')))
  assert.notDeepEqual(added(list('a', 'b')), added(list('a', 'c')))
  assert.notDeepEqual(added(list('a', 'b')), added(list('ab')))
  assert.notDeepEqual(added('<dc:title xml:lang="en">Tea</dc:title>'), added('<dc:title xml:lang="fr">Tea</dc:title>'))
  assert.equal(added('<!-- a note -->', ' plain="1"', '<notes>Tea</notes>')?.length, 3)
  assert.equal(added('</rdf:Description><dc:Thing/><rdf:Description>')?.length, 1)
  assert.equal(addedToXmp('my notes', metadata, {}), undefined)
})
