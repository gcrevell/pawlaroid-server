import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import fsPromises, { type FileHandle } from 'node:fs/promises'
import { request } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { v1Routes } from '../server/api/v1/routes.ts'
import { incomingDir, openPhotosDir } from '../server/photos/photos-dir.ts'
import { storeSettings } from '../server/settings/stored-settings.ts'
import { addAsset, addAssetFile, type AssetFileOptions } from './helpers/add-asset.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { fileHandlePrototype } from './helpers/file-handle.ts'
import { startApp } from './helpers/start-app.ts'

const alex = 1
const sam = 2
const photo = Buffer.from('a photo')
const digest = createHash('sha256').update(photo).digest()
const sha256 = digest.toString('hex')
const photoPath = '1/1970/01/IMG_0001.HEIC'

async function setUp(t: TestContext) {
  const photosDir = mkdtempSync(join(tmpdir(), 'pawlaroid-upload-'))
  openPhotosDir(photosDir)
  const clock = { t: 5 }
  const space = { free: Infinity, asked: [] as string[] }
  const freeBytes = (dir: string) => {
    space.asked.push(dir)
    return Promise.resolve(space.free)
  }
  const app = await startApp({ routes: v1Routes, photosDir, now: () => clock.t, freeBytes })
  t.after(async () => {
    await app.close()
    rmSync(photosDir, { recursive: true, force: true })
  })
  const { db } = app
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0), (${sam}, 'sam', 0)`)
  storeSettings(db, alex, [{ key: 'metadataFormat', value: 'off' }], 0)
  const deviceId = addDevice(db, alex)
  const headers = { Authorization: `Bearer ${addDeviceSession(db, alex, deviceId, 0)}` }
  const assetId = addAsset(db, alex, { deviceId, localId: 'local-1' })
  const declare = (file: AssetFileOptions = {}) => addAssetFile(db, assetId, { size: photo.length, sha256: digest, ...file })
  const urlOf = (id: number | string = assetId, hash = sha256) => `${app.base}/api/v1/assets/${id}/files/${hash}`
  const put = (body: BodyInit = photo, url = urlOf()) => {
    const init: RequestInit & { duplex: 'half' } = { method: 'PUT', headers, body, duplex: 'half' }
    return fetch(url, init)
  }
  const files = () => readdirSync(photosDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => relative(photosDir, join(entry.parentPath, entry.name))).sort()
  const rows = () => db.prepare('SELECT type, size, stored_at AS storedAt FROM asset_files ORDER BY id').all().map((row) => ({ ...row }))

  // Sends all but the last byte, and returns once the server has written them.
  const startPut = async () => {
    const answer = Promise.withResolvers<number | undefined>()
    const before = readdirSync(incomingDir(photosDir))
    const req = request(urlOf(), { method: 'PUT', headers: { ...headers, 'Content-Length': photo.length } }, (res) => {
      res.resume().on('end', () => answer.resolve(res.statusCode))
    }).on('error', answer.reject)
    req.write(photo.subarray(0, -1))
    await t.waitFor(() => {
      const added = readdirSync(incomingDir(photosDir)).filter((name) => !before.includes(name))
      assert.deepEqual(added.map((name) => statSync(join(incomingDir(photosDir), name)).size), [photo.length - 1])
    })
    return () => {
      req.end(photo.subarray(-1))
      return answer.promise
    }
  }
  const incoming = () => readdirSync(incomingDir(photosDir))
  return { base: app.base, db, photosDir, clock, space, headers, declare, urlOf, put, startPut, files, incoming, rows }
}

// Runs sync in place of each folder's fsync, and gives it the folder's inode.
async function mockFolderSync(t: TestContext, sync: (ino: number) => void | Promise<void>) {
  return t.mock.method(await fileHandlePrototype(), 'sync', async function (this: FileHandle) {
    const stats = await this.stat()
    if (stats.isDirectory()) await sync(stats.ino)
  }).mock
}

test('a declared photo is stored at its path, and the lookup lists it', async (t) => {
  const { base, photosDir, headers, declare, put, files, rows } = await setUp(t)
  declare()
  assert.equal((await put()).status, 201)
  assert.deepEqual(files(), [photoPath])
  assert.ok(readFileSync(join(photosDir, photoPath)).equals(photo))
  assert.deepEqual(rows(), [{ type: 'photo', size: photo.length, storedAt: 5 }])

  const lookup = await fetch(`${base}/api/v1/assets/lookup`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ cloudIds: [], localIds: ['local-1'] }),
  })
  const { assets } = await lookup.json() as { assets: { files: unknown }[] }
  assert.deepEqual(assets.map((asset) => asset.files), [[{ type: 'photo', sha256, isNewest: true }]])
})

test('sending to a stored photo gets 200 without receiving the body, with the hash in either case', async (t) => {
  const { photosDir, clock, declare, urlOf, put, files, rows } = await setUp(t)
  declare()
  await put()
  const { ino, mtimeMs } = statSync(join(photosDir, photoPath))
  clock.t = 9
  const res = await put(Buffer.from('a phony'), urlOf(undefined, sha256.toUpperCase()))
  assert.deepEqual([res.status, res.headers.get('connection')], [200, 'close'])
  assert.ok(readFileSync(join(photosDir, photoPath)).equals(photo))
  const after = statSync(join(photosDir, photoPath))
  assert.deepEqual([after.ino, after.mtimeMs, rows()[0].storedAt, files()], [ino, mtimeMs, 5, [photoPath]])
})

test('each refusal has its status and code, and stores nothing', async (t) => {
  const { db, declare, urlOf, put, files, rows } = await setUp(t)
  declare()
  const samsAsset = addAsset(db, sam)
  addAssetFile(db, samsAsset, { size: photo.length, sha256: digest })
  const removed = Buffer.alloc(32, 7)
  declare({ sha256: removed, storedAt: 1, removedAt: 2 })
  const before = rows()
  const assertRefused = async (res: Response, status: number, code: string, connection = 'close') => {
    assert.deepEqual([res.status, (await res.json() as { code: string }).code, res.headers.get('connection')], [status, code, connection])
  }

  for (const id of [999, 'abc', samsAsset]) await assertRefused(await put(photo, urlOf(id)), 404, 'asset_not_found')
  for (const hash of ['ab'.repeat(32), `${sha256}zz`, 'abc', removed.toString('hex')]) {
    await assertRefused(await put(photo, urlOf(undefined, hash)), 404, 'file_not_declared')
  }
  await assertRefused(await put(new Blob([photo]).stream()), 411, 'length_required')
  await assertRefused(await put(Buffer.from('a photo!')), 400, 'size_mismatch')
  await assertRefused(await put(Buffer.from('a phony')), 422, 'checksum_mismatch', 'keep-alive')
  assert.deepEqual(files(), [])
  assert.deepEqual(rows(), before)
})

test('two uploads of one file at once both succeed and leave one file', async (t) => {
  const { clock, declare, startPut, files, rows } = await setUp(t)
  declare()
  const finishFirst = await startPut()
  const finishSecond = await startPut()
  assert.equal(await finishSecond(), 201)
  clock.t = 9
  assert.equal(await finishFirst(), 200)
  assert.deepEqual(files(), [photoPath])
  assert.deepEqual(rows(), [{ type: 'photo', size: photo.length, storedAt: 5 }])
})

test('two types with the same hash are both stored, one after the other or at once', async (t) => {
  await mockFolderSync(t, () => setTimeout(50))
  for (const atOnce of [false, true]) {
    const { declare, put, startPut, files, rows } = await setUp(t)
    declare()
    declare({ type: 'fullSizePhoto' })
    if (atOnce) {
      const finishes = [await startPut(), await startPut()]
      assert.deepEqual(await Promise.all(finishes.map((finish) => finish())), [201, 201])
    } else {
      assert.deepEqual([(await put()).status, (await put()).status], [201, 201])
    }
    assert.deepEqual(files(), [photoPath, '1/1970/01/IMG_0001_edited.HEIC'])
    assert.deepEqual(rows().map(({ storedAt }) => storedAt), [5, 5])
  }
})

test('a file removed while it uploads again is not put back', async (t) => {
  const { db, declare, startPut, files } = await setUp(t)
  declare()
  const finish = await startPut()
  db.exec('UPDATE asset_files SET stored_at = 6, removed_at = 7')
  assert.equal(await finish(), 404)
  assert.deepEqual(files(), [])
})

test('a file described with another size while it uploads keeps the size that was checked', async (t) => {
  const { db, declare, startPut, rows } = await setUp(t)
  declare()
  const finish = await startPut()
  db.exec('UPDATE asset_files SET size = 1000')
  assert.equal(await finish(), 201)
  assert.deepEqual(rows(), [{ type: 'photo', size: photo.length, storedAt: 5 }])
})

test('a file whose row cannot be updated is not stored but stays on disk, and the next try stores it', async (t) => {
  t.mock.method(process.stderr, 'write', () => true)
  const { db, declare, put, files, rows } = await setUp(t)
  declare()
  db.exec(`CREATE TRIGGER refuse BEFORE UPDATE OF stored_at ON asset_files BEGIN SELECT RAISE(ABORT, 'refused'); END`)
  assert.equal((await put()).status, 500)
  assert.deepEqual([files(), rows()[0].storedAt], [[photoPath], null])
  db.exec('DROP TRIGGER refuse')
  assert.equal((await put()).status, 201)
  assert.deepEqual([files(), rows()[0].storedAt], [[photoPath], 5])
})

test("the file's folder is synced, and so are the parents of new folders", async (t) => {
  const { photosDir, declare, put } = await setUp(t)
  const synced: number[] = []
  await mockFolderSync(t, (ino) => { synced.push(ino) })
  const inodes = (...folders: string[]) => folders.map((folder) => statSync(join(photosDir, folder)).ino)
  declare()
  await put()
  assert.deepEqual(synced.splice(0), inodes('1/1970/01', '1/1970', '1', ''))
  declare({ type: 'fullSizePhoto' })
  await put()
  assert.deepEqual(synced, inodes('1/1970/01'))
})

test('a file system that cannot sync folders still stores files, and any other error does not', async (t) => {
  t.mock.method(process.stderr, 'write', () => true)
  const { declare, put, rows } = await setUp(t)
  let code = 'EIO'
  const syncs = await mockFolderSync(t, () => { throw Object.assign(new Error(code), { code }) })
  declare()
  assert.equal((await put()).status, 500)
  assert.equal(rows()[0].storedAt, null)
  code = 'EINVAL'
  assert.equal((await put()).status, 201)
  code = 'EBADF'
  declare({ type: 'fullSizePhoto' })
  assert.equal((await put()).status, 201)
  assert.deepEqual(rows().map(({ storedAt }) => storedAt), [5, 5])
  assert.ok(syncs.calls.every((call) => (call.this as FileHandle).fd === -1))
})

test('a file is refused without room for it plus 1 GiB, and stored once there is', async (t) => {
  const { db, photosDir, space, declare, put, files, incoming, rows } = await setUp(t)
  declare()
  space.free = photo.length + 1024 ** 3 - 1
  const res = await put()
  assert.deepEqual([res.status, (await res.json() as { code: string }).code, res.headers.get('connection')], [507, 'not_enough_space', 'close'])
  assert.deepEqual([space.asked, files(), incoming(), rows()[0].storedAt], [[photosDir], [], [], null])
  assert.deepEqual({ ...db.prepare('SELECT path FROM asset_files').get() }, { path: null })
  space.free++
  assert.equal((await put()).status, 201)
  assert.deepEqual([files(), rows()[0].storedAt], [[photoPath], 5])
})

const diskFull = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
const failures = [
  ['opening the temporary file', () => fsPromises, 'open'],
  ['writing', fileHandlePrototype, 'appendFile'],
  ['syncing the file', fileHandlePrototype, 'sync'],
  ['making the folder', () => fsPromises, 'mkdir'],
  ['moving it into place', () => fsPromises, 'rename'],
] as const

for (const [where, target, name] of failures) {
  test(`a disk that fills up while ${where} gets 507 and leaves nothing incoming, and the next try stores the file`, async (t) => {
    const { declare, put, incoming, rows } = await setUp(t)
    declare()
    // Only the first call fails: a mock that ran out of times would leave the wrapper behind in the module's exports.
    t.mock.method(await target() as unknown as Record<string, () => unknown>, name).mock.mockImplementationOnce(() => Promise.reject(diskFull))
    syncBuiltinESMExports()
    t.after(() => {
      t.mock.restoreAll()
      syncBuiltinESMExports()
    })
    const res = await put()
    assert.deepEqual([res.status, (await res.json() as { code: string }).code, res.headers.get('connection')], [507, 'disk_full', 'close'])
    assert.deepEqual([incoming(), rows()[0].storedAt], [[], null])
    assert.equal((await put()).status, 201)
  })
}

test('a disk that fills up while syncing the folder gets 507 too', async (t) => {
  const { declare, put, incoming, rows } = await setUp(t)
  declare()
  let fails = true
  await mockFolderSync(t, () => {
    if (fails) throw diskFull
  })
  const res = await put()
  assert.deepEqual([res.status, (await res.json() as { code: string }).code, res.headers.get('connection')], [507, 'disk_full', 'close'])
  assert.deepEqual([incoming(), rows()[0].storedAt], [[], null])
  fails = false
  assert.equal((await put()).status, 201)
})
