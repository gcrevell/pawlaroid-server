import { strict as assert } from 'node:assert'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { openDatabase } from '../server/db/open-database.ts'
import { catchUpMetadata } from '../server/photos/catch-up-metadata.ts'
import { addAsset, addAssetFile } from './helpers/add-asset.ts'
import { logOf, onRename, sentFile, startPhotoServer } from './helpers/photo-server.ts'
import { runServer } from './helpers/run-server.ts'

const xmp = (photo: number) => `1/2026/12/IMG_${photo}.xmp`

// Stores photos 1 to count while metadata files are off, then turns them on.
async function withoutMetadata(t: TestContext, count: number) {
  const server = await startPhotoServer(t)
  server.save('metadataFormat', 'off')
  const storePhoto = (photo: number) => server.store([sentFile('photo', `photo ${photo}`)], { originalFilename: `IMG_${photo}.HEIC` }, photo)
  for (let photo = 1; photo <= count; photo += 1) await storePhoto(photo)
  server.save('metadataFormat', 'xmp')
  const written = () => server.files().filter((path) => path.endsWith('.xmp'))
  return { ...server, storePhoto, written, catchUp: () => catchUpMetadata(server.db, server.photosDir) }
}

test('only files that are missing or out of date are written', async (t) => {
  const { db, photosDir, catchUp, written, read } = await withoutMetadata(t, 3)
  await catchUp()
  assert.deepEqual(written(), [xmp(1), xmp(2), xmp(3)])
  const inodes = () => [1, 2, 3].map((photo) => statSync(join(photosDir, xmp(photo))).ino)
  const before = inodes()
  db.exec('UPDATE assets SET favorite = 1 WHERE id = 2')
  await catchUp()
  assert.deepEqual(inodes().map((ino, index) => ino === before[index]), [true, false, true])
  assert.match(read(xmp(2)), /favorite>true/)
})

test('a photo with no stored file is skipped', async (t) => {
  const { describe, catchUp, written } = await withoutMetadata(t, 1)
  await describe([sentFile('photo', 'waiting')], {}, 2)
  await catchUp()
  assert.deepEqual(written(), [xmp(1)])
})

test('an upload during a pass is stored before the pass ends', async (t) => {
  const { catchUp, storePhoto, written } = await withoutMetadata(t, 5)
  let upload: Promise<number> | undefined
  let writtenBefore: string[] = []
  onRename(t, (to) => {
    if (to.endsWith('IMG_1.xmp')) upload = storePhoto(9)
    if (to.endsWith('IMG_9.HEIC')) writtenBefore = written()
    return setTimeout(30)
  })
  await catchUp()
  await upload
  assert.ok(writtenBefore.length > 0 && writtenBefore.length < 5, `${writtenBefore.length} were written first.`)
  assert.equal(written().length, 6)
})

test('a setting that changes during a pass applies to every photo, in one pass', async (t) => {
  const { db, save, catchUp, written, read } = await withoutMetadata(t, 3)
  let again: Promise<void> | undefined
  onRename(t, (to) => {
    if (again || !to.endsWith('IMG_2.xmp')) return
    db.exec('UPDATE assets SET favorite = 1')
    again = catchUp()
  })
  const first = catchUp()
  await first
  assert.equal(again, first)
  assert.deepEqual([1, 2, 3].map((photo) => /favorite>true/.test(read(xmp(photo)))), [true, true, true])

  db.exec('UPDATE assets SET favorite = 0')
  save('metadataFormat', 'off')
  await catchUp()
  assert.equal(written().length, 3)
  assert.match(read(xmp(1)), /favorite>true/)
})

test("a file that can't be written doesn't stop the rest, and a full disk does", async (t) => {
  const { catchUp, written } = await withoutMetadata(t, 3)
  const log = logOf(t)
  let code = 'EACCES'
  onRename(t, (to) => {
    if (code && to.endsWith('IMG_1.xmp')) throw Object.assign(new Error(code), { code })
  })
  await catchUp()
  assert.deepEqual([written(), log.length], [[xmp(2), xmp(3)], 1])

  const full = await withoutMetadata(t, 3)
  code = 'ENOSPC'
  log.length = 0
  await full.catchUp()
  assert.deepEqual(full.written(), [])
  assert.match(log.join(''), /^Couldn't write .*IMG_1\.xmp\. .*\nStopped writing metadata files, because the disk is full\. .*\n$/)
  code = ''
  await full.catchUp()
  assert.equal(full.written().length, 3)
})

test("a full disk under the database stops the rest too", async (t) => {
  const { db, catchUp, written } = await withoutMetadata(t, 3)
  const log = logOf(t)
  const { page_count: pages } = db.prepare('PRAGMA page_count').get() as { page_count: number }
  db.exec(`
    CREATE TABLE filler (bytes BLOB);
    CREATE TRIGGER fill BEFORE INSERT ON metadata_files BEGIN INSERT INTO filler VALUES (zeroblob(1000000)); END;
    PRAGMA max_page_count = ${pages + 10};
  `)
  await catchUp()
  assert.deepEqual(written(), [])
  assert.match(log.join(''), /^Couldn't write .*IMG_1\.xmp\. .*\nStopped writing metadata files, because the disk is full\. .*\n$/)
})

test('a setting that changes while the disk turns out to be full still gets its pass', async (t) => {
  const { catchUp, written } = await withoutMetadata(t, 3)
  const log = logOf(t)
  let again: Promise<void> | undefined
  onRename(t, () => {
    if (again) return
    again = catchUp()
    throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' })
  })
  await catchUp()
  assert.equal(written().length, 3)
  assert.equal(log.length, 1)
})

test("the metadata file of an edit that was deleted is deleted, unless it's someone else's", async (t) => {
  const { db, photosDir, save, store, write, read, files } = await startPhotoServer(t)
  save('metadataScope', 'file')
  const names = ['IMG_1234_edited', 'IMG_1234_edited-2', 'IMG_1234_edited-3', 'IMG_1234_edited-4'].map((name) => `1/2026/12/${name}.HEIC.xmp`)
  await store([sentFile('photo', 'original'), ...names.map((name) => sentFile('fullSizePhoto', name))])
  assert.ok(names.every((name) => files().includes(name)))
  const [, sentAgain, unfinished, replaced] = names
  // As if Pawlaroid stopped just after it deleted the edits, and one was described again since.
  db.exec(`UPDATE asset_files SET removed_at = 2 WHERE type = 'fullSizePhoto'`)
  db.prepare(`UPDATE asset_files SET stored_at = NULL, removed_at = NULL WHERE path || '.xmp' = ?`).run(sentAgain)
  db.prepare('UPDATE metadata_files SET content_sha256 = NULL WHERE path = ?').run(unfinished)
  const theirs = read(unfinished)
  write(replaced, 'notes')
  await catchUpMetadata(db, photosDir)
  assert.deepEqual(files().filter((path) => path.endsWith('.xmp')), ['1/2026/12/IMG_1234.HEIC.xmp', unfinished, replaced].sort())
  assert.deepEqual([read(unfinished), read(replaced)], [theirs, 'notes'])
  assert.equal(db.prepare('SELECT count(*) AS n FROM metadata_files').get()?.n, 1)
})

test('turning metadata files on through the API writes them, and changing another setting does not', async (t) => {
  const { base, headers, written } = await withoutMetadata(t, 2)
  const put = async (key: string, value: unknown) => {
    const body = JSON.stringify({ settings: [{ key, value }] })
    const res = await fetch(`${base}/api/v1/settings`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body })
    assert.equal(res.status, 200)
  }
  await put('fullSyncDays', 5)
  await setTimeout(50)
  assert.deepEqual(written(), [])
  await put('metadataFormat', 'xmp')
  await t.waitFor(() => assert.deepEqual(written(), [xmp(1), xmp(2)]))
  await put('metadataScope', 'file')
  await t.waitFor(() => assert.ok(written().includes('1/2026/12/IMG_2.HEIC.xmp')))
})

test('the server writes missing files when it starts', async (t) => {
  const { config, photos, start } = runServer(t)
  mkdirSync(config)
  const db = openDatabase(join(config, 'pawlaroid.db'))
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0)`)
  const path = '1/1970/01/IMG_0001.HEIC'
  addAssetFile(db, addAsset(db, 1, { pathBase: '1/1970/01/IMG_0001' }), { path, storedAt: 1 })
  db.close()
  mkdirSync(dirname(join(photos, path)), { recursive: true })
  writeFileSync(join(photos, path), 'x')

  await (await start()).listening()
  const file = join(photos, '1/1970/01/IMG_0001.xmp')
  await t.waitFor(() => assert.ok(existsSync(file)))
  assert.match(readFileSync(file, 'utf8'), /IMG_0001\.HEIC/)
})
