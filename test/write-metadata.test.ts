import { strict as assert } from 'node:assert'
import { mkdirSync, statSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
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
  const { photosDir, describe, put, read, write } = await startPhotoServer(t)
  const log = logOf(t)
  mkdirSync(join(photosDir, '1/2026/12/folder.xmp'), { recursive: true })
  write('1/2026/12/notes.xmp', 'my notes')
  write('1/2026/12/latin.xmp', Buffer.from('<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">Caf\xE9</rdf:RDF>', 'latin1'))
  symlinkSync('notes.xmp', join(photosDir, '1/2026/12/link.xmp'))
  for (const [index, name] of ['notes', 'latin', 'folder', 'link'].entries()) {
    const file = sentFile('photo', name)
    const id = await describe([file], { originalFilename: `${name}.HEIC` }, index + 1)
    assert.equal(await put(id, file), 201)
    assert.match(log[index], new RegExp(`^Left .*${name}.xmp alone`))
  }
  assert.equal(read('1/2026/12/notes.xmp'), 'my notes')
  assert.equal(log.length, 4)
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
  assert.match(log.join(''), /^Couldn't write the metadata file of photo 1\. ENOSPC: no space left on device\. The photo itself is stored\.\n$/)
  isFull = false
  await describe([photo])
  assert.deepEqual(favorites(read(path)), ['false'])
})

test('a photo described again while its file is written ends up with the newest details', async (t) => {
  const { describe, store, read } = await startPhotoServer(t)
  await store([photo])
  const writing = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  onRename(t, () => {
    writing.resolve()
    return resume.promise
  })
  const first = describe([photo], { favorite: true })
  await writing.promise
  await describe([photo], { favorite: false })
  resume.resolve()
  await first
  assert.deepEqual(favorites(read(path)), ['false'])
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
