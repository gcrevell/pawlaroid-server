import { strict as assert } from 'node:assert'
import { mkdirSync, statSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { logOf, onRename, sentFile, startPhotoServer } from './helpers/photo-server.ts'

const photo = sentFile('photo', 'original')
const video = sentFile('pairedVideo', 'video', 'IMG_1234.MOV')
const path = '1/2026/12/IMG_1234.xmp'
const favorites = (xmp: string) => xmp.match(/(?<=<pawlaroid:favorite>)\w+/g)

test('a Live Photo gets one metadata file, once its first file is stored', async (t) => {
  const { db, describe, put, files, read } = await startPhotoServer(t)
  const id = await describe([photo, video])
  await describe([photo, video], { favorite: true })
  assert.deepEqual(files(), [])
  assert.equal(await put(id, photo), 201)
  assert.deepEqual(files(), ['1/2026/12/IMG_1234.HEIC', path])
  assert.deepEqual(read(path).match(/(?<=pawlaroid:name>)IMG[^<]+/g), ['IMG_1234.HEIC'])
  await put(id, video)
  assert.deepEqual(files(), ['1/2026/12/IMG_1234.HEIC', '1/2026/12/IMG_1234.MOV', path])
  assert.deepEqual(read(path).match(/(?<=pawlaroid:name>)IMG[^<]+/g), ['IMG_1234.HEIC', 'IMG_1234.MOV'])
  assert.deepEqual({ ...db.prepare('SELECT asset_id, file_id, path, written_taken_at FROM metadata_files').get() }, {
    asset_id: id, file_id: null, path, written_taken_at: '2026-12-06T18:20:00-06:00',
  })
})

test("a change to a photo's details updates its file, and the same details again don't touch it", async (t) => {
  const { photosDir, describe, store, read } = await startPhotoServer(t)
  await store([photo])
  await describe([photo], { favorite: true, takenAt: '2027-01-01T10:00:00+01:00' })
  assert.deepEqual(favorites(read(path)), ['true'])
  assert.match(read(path), /<exif:DateTimeOriginal>2027-01-01T10:00:00\+01:00</)
  const { ino } = statSync(join(photosDir, path))
  await describe([photo], { favorite: true, takenAt: '2027-01-01T10:00:00+01:00' })
  assert.equal(statSync(join(photosDir, path)).ino, ino)
})

test('what another app added or changed survives an update', async (t) => {
  const { describe, store, read, write } = await startPhotoServer(t)
  await store([photo], { location: { latitude: 41.8781, longitude: -87.6298 } })
  write(path, read(path)
    .replace('<exif:Date', '<dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Tea</dc:title><exif:Date')
    .replace('41,52.686N', '10,0N'))
  for (const favorite of [true, false]) {
    await describe([photo], { favorite, takenAt: '2026-12-08T09:00:00Z', location: { latitude: 1, longitude: 1 } })
    assert.deepEqual(favorites(read(path)), [String(favorite)])
    assert.match(read(path), />Tea<[^]*>10,0N<[^]*<exif:DateTimeOriginal>2026-12-08T09:00:00\+00:00</)
  }
})

test("anything there that isn't an XMP file is left as it is, and the photo is still stored", async (t) => {
  const { photosDir, save, describe, put, store, read, write } = await startPhotoServer(t)
  const log = logOf(t)
  const names = ['notes', 'latin', 'folder', 'link']
  save('metadataFormat', 'off')
  for (const [index, name] of names.entries()) await store([sentFile('photo', name)], { originalFilename: `${name}.HEIC` }, index + 1)
  write('1/2026/12/notes.xmp', 'my notes')
  write('1/2026/12/latin.xmp', Buffer.from('<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">Caf\xE9</rdf:RDF>', 'latin1'))
  mkdirSync(join(photosDir, '1/2026/12/folder.xmp'))
  symlinkSync('notes.xmp', join(photosDir, '1/2026/12/link.xmp'))
  save('metadataFormat', 'xmp')
  for (const [index, name] of names.entries()) {
    const edit = sentFile('fullSizePhoto', `${name}, edited`)
    const files = [sentFile('photo', name), edit]
    const id = await describe(files, { originalFilename: `${name}.HEIC` }, index + 1)
    assert.match(log.splice(0).join(''), new RegExp(`^Left .*${name}.xmp alone.*\n$`))
    assert.equal(await put(id, edit), 201)
    assert.equal(log.splice(0).length, 1)
  }
  assert.equal(read('1/2026/12/notes.xmp'), 'my notes')
})

test("a new photo stays away from another photo's metadata file", async (t) => {
  const { photosDir, store, files, read, write } = await startPhotoServer(t)
  mkdirSync(join(photosDir, '1/2026/12'), { recursive: true })
  write('1/2026/12/IMG_1234.CR2', 'a photo from a camera')
  write(path, 'its metadata')
  await store([photo])
  assert.deepEqual(files(), ['1/2026/12/IMG_1234-2.HEIC', '1/2026/12/IMG_1234-2.xmp', '1/2026/12/IMG_1234.CR2', path])
  assert.equal(read(path), 'its metadata')
})

test('a revert takes the edit out of the metadata file', async (t) => {
  const { save, describe, store, read } = await startPhotoServer(t)
  save('keepOlderEdits', false)
  const names =() => read(path).match(/(?<=pawlaroid:name>)IMG[^<]+/g)
  await store([photo, sentFile('fullSizePhoto', 'edit')], { modifiedAt: '2026-12-07T00:00:00Z' })
  assert.deepEqual(names(), ['IMG_1234.HEIC', 'IMG_1234_edited.HEIC'])
  await describe([photo], { modifiedAt: '2026-12-08T00:00:00Z' })
  assert.deepEqual(names(), ['IMG_1234.HEIC'])
})

test('a write that is cut short before it is recorded is done again, even for the old details', async (t) => {
  const { db, describe, store, read } = await startPhotoServer(t)
  logOf(t)
  await store([photo])
  db.exec(`CREATE TRIGGER cut_short BEFORE UPDATE OF written_taken_at ON metadata_files BEGIN SELECT RAISE(ABORT, 'cut short'); END`)
  await describe([photo], { favorite: true })
  assert.deepEqual(favorites(read(path)), ['true'])
  db.exec('DROP TRIGGER cut_short')
  await describe([photo], { favorite: false })
  assert.deepEqual(favorites(read(path)), ['false'])
})

test('a write that fails is logged, leaves nothing incoming, and is made up for by the next change', async (t) => {
  const { describe, store, files, read } = await startPhotoServer(t)
  const log = logOf(t)
  let isFull = true
  onRename(t, (to) => {
    if (isFull && to.endsWith('.xmp')) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
  })
  await store([photo])
  assert.deepEqual(files(), ['1/2026/12/IMG_1234.HEIC'])
  assert.match(log.join(''), /^Couldn't write .*IMG_1234\.xmp\. ENOSPC: no space left on device\. The photo itself is stored\.\n$/)
  isFull = false
  await describe([photo])
  assert.deepEqual(favorites(read(path)), ['false'])
})

test('a photo described again while its file is written ends up with the newest details', async (t) => {
  const { db, describe, store, read } = await startPhotoServer(t)
  await store([photo])
  const writing = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  onRename(t, () => {
    writing.resolve()
    return resume.promise
  })
  const first = describe([photo], { favorite: true })
  await writing.promise
  const second = describe([photo], { favorite: false })
  while (db.prepare('SELECT favorite FROM assets').get()?.favorite) await setTimeout(1)
  resume.resolve()
  await first
  assert.deepEqual(favorites(read(path)), ['false'])
  await second
})

const namesIn = (xmp: string) => xmp.match(/(?<=pawlaroid:name>)IMG[^<]+/g)

test('with a metadata file for every file, each lists only its own file, and a change updates them all', async (t) => {
  const { save, describe, store, files, read } = await startPhotoServer(t)
  save('metadataScope', 'file')
  const stored = [photo, video, sentFile('fullSizePhoto', 'edit'), sentFile('fullSizePairedVideo', 'edited video', 'IMG_1234.MOV'), sentFile('adjustmentData', 'changes')]
  await store(stored)
  const written = files().filter((name) => name.endsWith('.xmp'))
  const expected = ['IMG_1234.HEIC', 'IMG_1234.MOV', 'IMG_1234_edited.HEIC', 'IMG_1234_edited.MOV']
  assert.deepEqual(written, expected.map((name) => `1/2026/12/${name}.xmp`))
  assert.deepEqual(written.map((name) => namesIn(read(name))), expected.map((name) => [name]))
  await describe(stored, { favorite: true })
  assert.deepEqual(written.flatMap((name) => favorites(read(name))), ['true', 'true', 'true', 'true'])
})

test("an upload is stored even if its metadata can't be checked", async (t) => {
  const { db, describe, put, files } = await startPhotoServer(t)
  const log = logOf(t)
  const id = await describe([photo])
  db.exec('ALTER TABLE metadata_files RENAME TO gone')
  assert.equal(await put(id, photo), 201)
  assert.deepEqual(files(), ['1/2026/12/IMG_1234.HEIC'])
  assert.match(log.join(''), /^Couldn't check the metadata files of photo 1\. no such table: metadata_files\. The photo itself is stored\.\n$/)
})

test('with JSON picked, storing a photo writes .json files and no .xmp, in both scopes', async (t) => {
  const { save, describe, store, files, read, write } = await startPhotoServer(t)
  const log = logOf(t)
  save('metadataFormat', 'json')
  await store([photo, video])
  assert.deepEqual(files(), ['1/2026/12/IMG_1234.HEIC', '1/2026/12/IMG_1234.MOV', '1/2026/12/IMG_1234.json'])
  write('1/2026/12/IMG_1234.json', read('1/2026/12/IMG_1234.json').replace('{', '{ "title": "Tea",'))
  await describe([photo, video], { favorite: true })
  const { title, favorite, files: listed } = JSON.parse(read('1/2026/12/IMG_1234.json')) as { title: string, favorite: boolean, files: unknown[] }
  assert.deepEqual([title, favorite, listed.length], ['Tea', true, 2])

  write('1/2026/12/IMG_1234.json', '[]')
  await describe([photo, video], { favorite: false })
  assert.equal(read('1/2026/12/IMG_1234.json'), '[]')
  assert.match(log.join(''), /^Left .*IMG_1234\.json alone, because it isn't a JSON file that Pawlaroid can add to\./)

  save('metadataScope', 'file')
  await store([sentFile('photo', 'other'), sentFile('pairedVideo', 'other video', 'IMG_1234.MOV')], { originalFilename: 'IMG_5.HEIC' }, 2)
  assert.deepEqual(files().filter((name) => name.includes('IMG_5')), ['HEIC', 'HEIC.json', 'MOV', 'MOV.json'].map((end) => `1/2026/12/IMG_5.${end}`))
})

test("an edit's metadata file is deleted with it, in either format", async (t) => {
  const { save, describe, put, store, files } = await startPhotoServer(t)
  save('keepOlderEdits', false)
  save('metadataScope', 'file')
  const stored = [photo, sentFile('fullSizePhoto', 'edit')]
  await store(stored, { modifiedAt: '2026-12-07T00:00:00Z' })
  save('metadataFormat', 'json')
  await describe([photo], { modifiedAt: '2026-12-08T00:00:00Z' })
  assert.deepEqual(files(), ['HEIC', 'HEIC.json'].map((end) => `1/2026/12/IMG_1234.${end}`))
  assert.equal(await put(await describe(stored, { modifiedAt: '2026-12-09T00:00:00Z' }), stored[1]), 201)
  assert.deepEqual(files().filter((name) => name.includes('_edited')).map((name) => name.split('.').at(-1)), ['HEIC', 'json'])
  await describe([photo], { modifiedAt: '2026-12-10T00:00:00Z' })
  assert.deepEqual(files(), ['HEIC', 'HEIC.json'].map((end) => `1/2026/12/IMG_1234.${end}`))
})

test("a photo's file never goes into another photo's metadata file", async (t) => {
  const { save, describe, store, files, read } = await startPhotoServer(t)
  const log = logOf(t)
  await store([photo, video], {}, 1)
  await store([sentFile('photo', 'other', 'IMG_1234.HEIC.JPG')], { originalFilename: 'IMG_1234.HEIC.JPG' }, 2)
  const taken = '1/2026/12/IMG_1234.HEIC.xmp'
  const before = read(taken)
  save('metadataScope', 'file')
  await describe([photo, video], {}, 1)
  assert.equal(read(taken), before)
  assert.match(log[0], /^Didn't write a metadata file for photo 1, because .*IMG_1234\.HEIC\.xmp belongs to photo 2\.\n$/)
  assert.ok(files().includes('1/2026/12/IMG_1234.MOV.xmp'))
})

test('with the setting off nothing is written, and the files already there stay', async (t) => {
  const { save, describe, store, files, read } = await startPhotoServer(t)
  await store([photo])
  save('metadataFormat', 'off')
  await describe([photo], { favorite: true })
  await store([sentFile('photo', 'other')], { originalFilename: 'IMG_5.HEIC' }, 2)
  assert.deepEqual(files(), ['1/2026/12/IMG_1234.HEIC', path, '1/2026/12/IMG_5.HEIC'])
  assert.deepEqual(favorites(read(path)), ['false'])
})
