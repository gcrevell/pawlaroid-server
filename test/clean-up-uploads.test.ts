import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { openDatabase } from '../server/db/open-database.ts'
import { cleanUpUploads } from '../server/photos/clean-up-uploads.ts'
import { openPhotosDir } from '../server/photos/photos-dir.ts'
import { addAsset, addAssetFile, type AssetFileOptions } from './helpers/add-asset.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { runServer } from './helpers/run-server.ts'
import { startApp } from './helpers/start-app.ts'

const alex = 1
const photo = Buffer.from('a photo')
const digest = createHash('sha256').update(photo).digest()
const photoPath = '1/1970/01/IMG_0001.HEIC'

function setUp(t: TestContext) {
  const db = openDatabase(':memory:')
  const photosDir = mkdtempSync(join(tmpdir(), 'pawlaroid-clean-up-'))
  t.after(() => {
    if (db.isOpen) db.close()
    rmSync(photosDir, { recursive: true, force: true })
  })
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0)`)
  const assetId = addAsset(db, alex)
  const write = (path: string, content: string | Buffer) => {
    mkdirSync(dirname(join(photosDir, path)), { recursive: true })
    writeFileSync(join(photosDir, path), content)
  }
  let count = 0
  // The row's size is 7 bytes, like the content 'a photo'.
  const addFile = (path: string | null, options: AssetFileOptions = {}) => addAssetFile(db, assetId, { path, size: photo.length, sha256: Buffer.alloc(32, count += 1), ...options })
  const read = (path: string) => readFileSync(join(photosDir, path), 'utf8')
  return { db, photosDir, assetId, write, addFile, read }
}

test('a file whose row was never stored is deleted, and the path stays reserved for the next upload', async (t) => {
  const { db, photosDir, write } = setUp(t)
  const deviceId = addDevice(db, alex)
  const headers = { Authorization: `Bearer ${addDeviceSession(db, alex, deviceId, 0)}` }
  const assetId = addAsset(db, alex, { deviceId, localId: 'local-1', pathBase: '1/1970/01/IMG_0001' })
  addAssetFile(db, assetId, { size: photo.length, sha256: digest, path: photoPath })
  write(photoPath, 'cut off')
  cleanUpUploads(db, photosDir)
  assert.equal(existsSync(join(photosDir, photoPath)), false)
  assert.equal(db.prepare('SELECT path FROM asset_files WHERE asset_id = ?').get(assetId)?.path, photoPath)

  openPhotosDir(photosDir)
  const app = await startApp({ routes: v1Routes, photosDir, db, now: () => 5 })
  try {
    const res = await fetch(`${app.base}/api/v1/assets/${assetId}/files/${digest.toString('hex')}`, { method: 'PUT', headers, body: photo })
    assert.equal(res.status, 201)
    assert.deepEqual(readdirSync(join(photosDir, '1/1970/01')), ['IMG_0001.HEIC', 'IMG_0001.xmp'])
    assert.equal(readFileSync(join(photosDir, photoPath), 'utf8'), 'a photo')
  } finally {
    await app.close()
  }
})

test('the leftover file of a removed row is deleted, whether or not the row was stored', (t) => {
  const { db, photosDir, write, addFile } = setUp(t)
  addFile('removed/stored.jpg', { storedAt: 1, removedAt: 2 })
  addFile('removed/unstored.jpg', { removedAt: 2 })
  write('removed/stored.jpg', 'a photo')
  write('removed/unstored.jpg', 'a photo')
  cleanUpUploads(db, photosDir)
  assert.deepEqual(readdirSync(join(photosDir, 'removed')), [])
})

test('stored files and files Pawlaroid does not know are left alone, and a row without a file is fine', (t) => {
  const log = t.mock.method(process.stderr, 'write', () => true)
  const { db, photosDir, write, addFile, read } = setUp(t)
  addFile('kept/stored.jpg', { storedAt: 1 })
  addFile('kept/gone.jpg')
  addFile('kept/stored.jpg/under-a-file.jpg')
  addFile('kept/removed-gone.jpg', { storedAt: 1, removedAt: 2 })
  addFile(null)
  write('kept/stored.jpg', 'a photo')
  write('kept/unreserved.jpg', 'a photo')
  write('kept/unknown.jpg', 'a photo')
  cleanUpUploads(db, photosDir)
  assert.equal(log.mock.callCount(), 0)
  assert.deepEqual(readdirSync(join(photosDir, 'kept')).sort(), ['stored.jpg', 'unknown.jpg', 'unreserved.jpg'])
  assert.deepEqual(['stored.jpg', 'unknown.jpg', 'unreserved.jpg'].map((name) => read(`kept/${name}`)), ['a photo', 'a photo', 'a photo'])
})

test("something at a reserved path that isn't a regular file of the row's size is left alone", (t) => {
  const { db, photosDir, write, addFile, read } = setUp(t)
  addFile('theirs/longer.jpg')
  addFile('theirs/shorter.jpg', { removedAt: 2 })
  addFile('theirs/folder.jpg')
  addFile('theirs/link.jpg', { removedAt: 2 })
  write('theirs/longer.jpg', 'a longer photo')
  write('theirs/shorter.jpg', 'photo')
  write('theirs/folder.jpg/inside.txt', 'a photo')
  write('e/ob', 'a photo')
  // A link's own size is the length of its target, so this one is 7 bytes like the row's size.
  symlinkSync('../e/ob', join(photosDir, 'theirs/link.jpg'))
  cleanUpUploads(db, photosDir)
  assert.deepEqual([read('theirs/longer.jpg'), read('theirs/shorter.jpg'), read('theirs/folder.jpg/inside.txt'), read('e/ob')], ['a longer photo', 'photo', 'a photo', 'a photo'])
  assert.ok(lstatSync(join(photosDir, 'theirs/link.jpg')).isSymbolicLink())
})

test('a file that cannot be deleted or checked is logged as that, and the others are still deleted', { skip: process.getuid?.() === 0 && 'root can delete anywhere' }, (t) => {
  const log = t.mock.method(process.stderr, 'write', () => true)
  const { db, photosDir, write, addFile } = setUp(t)
  addFile('locked/stuck.jpg')
  addFile('hidden/unchecked.jpg')
  addFile('second/other.jpg')
  for (const path of ['locked/stuck.jpg', 'hidden/unchecked.jpg', 'second/other.jpg']) write(path, 'a photo')
  chmodSync(join(photosDir, 'locked'), 0o500)
  chmodSync(join(photosDir, 'hidden'), 0o000)
  try {
    cleanUpUploads(db, photosDir)
  } finally {
    chmodSync(join(photosDir, 'locked'), 0o700)
    chmodSync(join(photosDir, 'hidden'), 0o700)
  }
  assert.deepEqual(['locked/stuck.jpg', 'hidden/unchecked.jpg', 'second/other.jpg'].map((path) => existsSync(join(photosDir, path))), [true, true, false])
  const [deleting, checking, ...more] = log.mock.calls.map((call) => String(call.arguments[0]))
  assert.equal(more.length, 0)
  assert.ok(deleting.startsWith(`Couldn't delete ${join(photosDir, 'locked/stuck.jpg')},`))
  assert.ok(deleting.includes('Delete it yourself.'))
  assert.ok(checking.startsWith(`Couldn't check ${join(photosDir, 'hidden/unchecked.jpg')},`))
  assert.ok(!checking.includes('Delete it yourself'))
})

test('the server cleans up before it listens', async (t) => {
  const { config, photos, start } = runServer(t)
  mkdirSync(config)
  const db = openDatabase(join(config, 'pawlaroid.db'))
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0)`)
  addAssetFile(db, addAsset(db, alex), { size: photo.length, path: photoPath })
  db.close()
  mkdirSync(dirname(join(photos, photoPath)), { recursive: true })
  writeFileSync(join(photos, photoPath), 'cut off')

  const server = await start()
  await server.listening()
  assert.equal(existsSync(join(photos, photoPath)), false)
})
