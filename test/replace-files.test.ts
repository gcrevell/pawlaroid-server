import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import type { AssetFields } from '../server/api/asset-fields.ts'
import { v1Routes } from '../server/api/v1/routes.ts'
import { incomingDir, incomingName, openPhotosDir } from '../server/photos/photos-dir.ts'
import { storeSettings, type SettingValue } from '../server/settings/stored-settings.ts'
import type { SettingKey } from '../server/settings/setting-definitions.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { startApp } from './helpers/start-app.ts'

const alex = 1
const sam = 2

type SentFile = AssetFields['files'][number] & { content: string }

function sentFile(type: SentFile['type'], content: string): SentFile {
  return { type, originalFilename: 'IMG_0001.HEIC', uti: 'public.heic', size: content.length, sha256: createHash('sha256').update(content).digest('hex'), content }
}

const photo = sentFile('photo', 'original')
const edit1 = sentFile('fullSizePhoto', 'edit 1')
const edit2 = sentFile('fullSizePhoto', 'edit 2')
const edit3 = sentFile('fullSizePhoto', 'edit 3')

const changes1 = sentFile('adjustmentData', 'changes 1')
const video = sentFile('pairedVideo', 'video')
const editedVideo = sentFile('fullSizePairedVideo', 'edited video')

const day = (number: number) => `2026-12-0${number}T00:00:00Z`

// Holds every delete of a stored file until resume is called.
function holdDeletes(t: TestContext, photosDir: string) {
  const { rm } = fs
  const deleting = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  t.mock.method(fs, 'rm', async (...args: Parameters<typeof rm>) => {
    if (!String(args[0]).startsWith(incomingDir(photosDir))) {
      deleting.resolve()
      await resume.promise
    }
    await rm(...args)
  })
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  return { deleting: deleting.promise, resume: resume.resolve }
}

async function setUp(t: TestContext, freeBytes = () => Promise.resolve(Infinity)) {
  const photosDir = mkdtempSync(join(tmpdir(), 'pawlaroid-replace-'))
  openPhotosDir(photosDir)
  const clock = { t: 1000 }
  const app = await startApp({ routes: v1Routes, photosDir, now: () => clock.t, freeBytes })
  t.after(async () => {
    await app.close()
    rmSync(photosDir, { recursive: true, force: true })
  })
  const { db } = app
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0), (${sam}, 'sam', 0)`)
  const headers = { Authorization: `Bearer ${addDeviceSession(db, alex, addDevice(db, alex), 0)}` }
  const save = (key: SettingKey, value: SettingValue, userId = alex) => storeSettings(db, userId, [{ key, value }], 0)
  save('metadataFormat', 'off')

  // Each description comes a second after the one before, and the first photo described has to be photo 1.
  const describe = async (files: SentFile[], modifiedAt: string | null = null, id = 1) => {
    clock.t += 1000
    const res = await fetch(`${app.base}/api/v1/assets`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cloudId: `cloud-${id}`, localId: `local-${id}`, originalFilename: 'IMG_0001.HEIC', mediaType: 'image', mediaSubtypes: 0,
        burstId: null, burstSelection: 0, representsBurst: false, takenAt: null, modifiedAt, location: null,
        width: null, height: null, durationMs: null, favorite: false, hidden: false, files,
      }),
    })
    assert.ok(res.ok)
  }
  const put = async ({ sha256, content }: SentFile, body = content, id = 1) =>
    (await fetch(`${app.base}/api/v1/assets/${id}/files/${sha256}`, { method: 'PUT', headers, body })).status
  const store = async (files: SentFile[], modifiedAt?: string) => {
    await describe(files, modifiedAt)
    for (const file of files) await put(file)
  }

  const kept = () => {
    const contents = readdirSync(photosDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.parentPath.endsWith(incomingName))
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')).sort()
    const stored = db.prepare('SELECT path FROM asset_files WHERE stored_at IS NOT NULL AND removed_at IS NULL').all()
      .map(({ path }) => readFileSync(join(photosDir, path as string), 'utf8')).sort()
    assert.deepEqual(contents, stored)
    return contents
  }

  // The isNewest of each of these files of photo 1, undefined for one that isn't listed. The lookup and the full sync have to agree.
  const newest = async (...files: SentFile[]) => {
    const lookup = await fetch(`${app.base}/api/v1/assets/lookup`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ cloudIds: ['cloud-1', 'cloud-2'], localIds: [] }),
    })
    const answer = await lookup.json() as { assets: { files: { type: string, sha256: string, isNewest: boolean }[] }[] }
    assert.deepEqual(await (await fetch(`${app.base}/api/v1/assets`, { headers })).json(), answer)
    return files.map(({ type, sha256 }) => answer.assets[0].files.find((file) => file.type === type && file.sha256 === sha256)?.isNewest)
  }
  return { db, photosDir, clock, save, describe, put, store, kept, newest }
}

test('describing a second edit makes the first one not the newest, even before the second is stored', async (t) => {
  const { store, describe, put, newest } = await setUp(t)
  await store([photo, edit1], day(1))
  assert.deepEqual(await newest(photo, edit1), [true, true])
  await describe([photo, edit2], day(2))
  assert.deepEqual(await newest(photo, edit1, edit2), [true, false, undefined])
  await put(edit2)
  assert.deepEqual(await newest(photo, edit1, edit2), [true, false, true])
})

test('a second edit described on its own still makes the first one not the newest', async (t) => {
  const { store, describe, newest } = await setUp(t)
  await store([edit1], day(1))
  await describe([edit2], day(2))
  assert.deepEqual(await newest(edit1), [false])
})

test("describing another photo later leaves this one's files the newest", async (t) => {
  const { store, describe, newest } = await setUp(t)
  await store([photo, edit1], day(1))
  await describe([photo, edit2], day(2), 2)
  assert.deepEqual(await newest(photo, edit1), [true, true])
})

test('leaving an edit out of a description makes it not the newest, until one that is not behind lists it again', async (t) => {
  const { store, describe, newest } = await setUp(t)
  await store([photo, edit1], day(1))
  await describe([photo], day(3))
  assert.deepEqual(await newest(photo, edit1), [true, false])
  await describe([photo, edit1], day(2))
  assert.deepEqual(await newest(photo, edit1), [true, false])
  await describe([photo, edit1], day(3))
  assert.deepEqual(await newest(photo, edit1), [true, true])
})

test("by default a new edit replaces nothing, whatever another account's settings are", async (t) => {
  const { save, store, kept } = await setUp(t)
  save('keepOlderEdits', false, sam)
  save('edits', 'edit', sam)
  await store([photo, edit1])
  await store([photo, edit2])
  assert.deepEqual(kept(), ['edit 1', 'edit 2', 'original'])
})

test('without older edits, a new edit replaces every earlier one and its .AAE, and their rows stay', async (t) => {
  const { db, save, store, kept } = await setUp(t)
  await store([photo, edit1, sentFile('adjustmentData', 'changes 1')])
  await store([photo, edit2, sentFile('adjustmentData', 'changes 2')])
  save('keepOlderEdits', false)
  await store([photo, edit3, sentFile('adjustmentData', 'changes 3')])
  assert.deepEqual(kept(), ['changes 3', 'edit 3', 'original'])
  assert.equal(db.prepare('SELECT count(*) AS n FROM asset_files WHERE removed_at = 4000').get()?.n, 4)
})

test("a replaced edit takes its metadata file with it, and the others' stay", async (t) => {
  const { db, photosDir, save, store } = await setUp(t)
  save('metadataFormat', 'xmp')
  save('metadataScope', 'file')
  save('keepOlderEdits', false)
  await store([photo, edit1])
  await store([photo, edit2])
  const written = db.prepare('SELECT path FROM metadata_files ORDER BY path').all().map(({ path }) => path as string)
  assert.deepEqual(written, ['1/1970/01/IMG_0001.HEIC.xmp', '1/1970/01/IMG_0001_edited-2.HEIC.xmp'])
  assert.deepEqual(readdirSync(join(photosDir, '1/1970/01')).filter((name) => name.endsWith('.xmp')).map((name) => `1/1970/01/${name}`).sort(), written)
})

test('with just the edit, an edit replaces the original of its own type, and no older edit', async (t) => {
  const pairs = [
    [photo, edit1],
    [sentFile('video', 'video'), sentFile('fullSizeVideo', 'edited video')],
    [sentFile('pairedVideo', 'paired'), sentFile('fullSizePairedVideo', 'edited paired')],
  ]
  for (const [original, edit] of pairs) {
    const { save, store, kept } = await setUp(t)
    save('edits', 'edit')
    await store(pairs.map(([each]) => each))
    await store([edit])
    assert.deepEqual(kept(), [...pairs.map(([each]) => each).filter((each) => each !== original), edit].map(({ content }) => content).sort())
  }

  const { save, store, kept } = await setUp(t)
  save('edits', 'edit')
  await store([photo, edit1, sentFile('alternatePhoto', 'raw')])
  assert.deepEqual(kept(), ['edit 1', 'raw'])
  await store([edit2])
  assert.deepEqual(kept(), ['edit 1', 'edit 2', 'raw'])
})

test('nothing is deleted when a setting changes, or when an edit fails its checksum, until an edit is stored', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  await store([photo, edit1])
  save('keepOlderEdits', false)
  save('edits', 'edit')
  await describe([photo, edit2])
  assert.equal(await put(edit2, 'edit !'), 422)
  assert.equal(await put(photo), 200)
  assert.deepEqual(kept(), ['edit 1', 'original'])
  assert.equal(await put(edit2), 201)
  assert.deepEqual(kept(), ['edit 2'])
})

test("a photo's edit leaves the files of another photo alone", async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  await store([photo])
  await describe([edit1])
  const others = [sentFile('photo', 'other original'), sentFile('fullSizePhoto', 'other edit')]
  await describe(others, null, 2)
  for (const other of others) assert.equal(await put(other, other.content, 2), 201)
  save('keepOlderEdits', false)
  save('edits', 'edit')
  assert.equal(await put(edit1), 201)
  assert.deepEqual(kept(), ['edit 1', 'other edit', 'other original'])
  await store([edit2])
  assert.deepEqual(kept(), ['edit 2', 'other edit', 'other original'])
})

test('when an older edit arrives after a newer one, the newer one stays, and the older one only with older edits kept', async (t) => {
  for (const keepsOlder of [true, false]) {
    const { save, describe, put, kept } = await setUp(t)
    save('keepOlderEdits', keepsOlder)
    await describe([photo, edit1])
    await describe([photo, edit2])
    assert.deepEqual([await put(edit2), await put(edit1)], [201, 201])
    assert.deepEqual(kept(), keepsOlder ? ['edit 1', 'edit 2'] : ['edit 2'])
  }
})

test('an older edit is kept while the newer one is still missing', async (t) => {
  const { save, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await describe([edit1])
  await describe([edit2])
  assert.equal(await put(edit2, 'edit !'), 422)
  assert.equal(await put(edit1), 201)
  assert.deepEqual(kept(), ['edit 1'])
  assert.equal(await put(edit2), 201)
  assert.deepEqual(kept(), ['edit 2'])
})

test('an edit that arrives after the photo was reverted leaves the original alone', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('edits', 'edit')
  await describe([photo, edit1])
  await store([photo])
  assert.equal(await put(edit1), 201)
  assert.deepEqual(kept(), ['edit 1', 'original'])
})

test('an edit that arrives late replaces no other edit until the newest one is stored', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  const [day1, day2, day3, day5] = [1, 2, 3, 5].map((day) => `2026-12-0${day}T00:00:00Z`)
  await store([photo, edit1], day1)
  await describe([photo, edit2], day2)
  const edit5 = sentFile('fullSizePhoto', 'edit 5')
  await describe([edit5], day5)
  await store([photo, edit3], day3)
  assert.equal(await put(edit2), 201)
  assert.deepEqual(kept(), ['edit 1', 'edit 2', 'edit 3', 'original'])
  assert.equal(await put(edit5), 201)
  assert.deepEqual(kept(), ['edit 5', 'original'])
})

test('with just the original, an edit that still arrives replaces nothing and is kept', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await describe([photo, edit1])
  await store([photo, edit2])
  await describe([photo, edit3])
  save('edits', 'original')
  assert.deepEqual([await put(edit1), await put(edit3)], [201, 201])
  assert.deepEqual(kept(), ['edit 1', 'edit 2', 'edit 3', 'original'])
})

test('two edits in one description do not replace each other', async (t) => {
  const { save, store, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([edit1, edit2])
  assert.deepEqual(kept(), ['edit 1', 'edit 2'])
})

test('a new edit still replaces the last one after the clock was set back', async (t) => {
  const { clock, save, store, kept } = await setUp(t)
  save('keepOlderEdits', false)
  clock.t = 900_000
  await store([edit1])
  clock.t = 1000
  await store([edit2])
  assert.deepEqual(kept(), ['edit 2'])
})

test('an edit from a device that is behind replaces nothing, and goes when the next edit is stored', async (t) => {
  const { db, save, store, kept } = await setUp(t)
  save('keepOlderEdits', false)
  save('edits', 'edit')
  await store([edit2], '2026-12-02T00:00:00Z')
  for (const behind of ['2026-12-01T00:00:00Z', '2026-12-01T12:00:00Z']) await store([photo, edit1], behind)
  assert.deepEqual(kept(), ['edit 1', 'edit 2', 'original'])
  assert.equal(db.prepare('SELECT modified_at FROM assets').get()?.modified_at, Date.parse('2026-12-02T00:00:00Z'))
  await store([edit3], '2026-12-03T00:00:00Z')
  assert.deepEqual(kept(), ['edit 3'])
})

test('a replaced edit that a device behind the others sends again does not replace the newer one', async (t) => {
  const { save, store, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([edit1], '2026-12-01T00:00:00Z')
  await store([edit2], '2026-12-02T00:00:00Z')
  await store([edit1], '2026-12-01T00:00:00Z')
  assert.deepEqual(kept(), ['edit 2'])
  await store([edit1], '2026-12-03T00:00:00Z')
  assert.deepEqual(kept(), ['edit 1'])
})

test('a file that cannot be deleted is logged, and the new edit is stored', async (t) => {
  const { db, photosDir, save, store, describe, put } = await setUp(t)
  save('keepOlderEdits', false)
  await store([edit1])
  const path = join(photosDir, db.prepare('SELECT path FROM asset_files').get()?.path as string)
  rmSync(path)
  mkdirSync(path)
  const log = t.mock.method(process.stderr, 'write', () => true)
  await describe([edit2])
  assert.equal(await put(edit2), 201)
  assert.ok(String(log.mock.calls[0].arguments[0]).startsWith(`Couldn't delete ${path}, which an edit or a revert replaced. `))
  assert.deepEqual(db.prepare('SELECT removed_at FROM asset_files ORDER BY id').all().map((row) => row.removed_at), [3000, null])
})

test('when the old edit cannot be marked as removed, it stays and the new one is not stored', async (t) => {
  t.mock.method(process.stderr, 'write', () => true)
  const { db, photosDir, save, store, describe, put } = await setUp(t)
  save('keepOlderEdits', false)
  await store([edit1])
  db.exec(`CREATE TRIGGER refuse BEFORE UPDATE OF removed_at ON asset_files WHEN NEW.removed_at > 0 BEGIN SELECT RAISE(ABORT, 'refused'); END`)
  await describe([edit2])
  assert.equal(await put(edit2), 500)
  const [first, second] = db.prepare('SELECT path, stored_at, removed_at FROM asset_files ORDER BY id').all()
  assert.deepEqual([first.removed_at, second.stored_at], [null, null])
  assert.equal(readFileSync(join(photosDir, first.path as string), 'utf8'), 'edit 1')
})

test('an edit sent again while its old file is being deleted is stored', async (t) => {
  const { photosDir, save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([edit1])
  await describe([edit2])
  const { deleting, resume } = holdDeletes(t, photosDir)
  const second = put(edit2)
  await Promise.race([deleting, second])
  await describe([edit1])
  const first = put(edit1)
  await Promise.race([first, setTimeout(200)])
  resume()
  assert.deepEqual(await Promise.all([second, first]), [201, 201])
  assert.deepEqual(kept(), ['edit 1'])
})

test('a revert with the original stored removes the edit and its .AAE at once, even if a later edit never arrived', async (t) => {
  const { save, store, describe, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo, edit1, changes1], day(1))
  await describe([photo, edit2], day(2))
  await describe([photo], day(3))
  assert.deepEqual(kept(), ['original'])
})

test("a revert leaves another photo's edit alone, even one that is waiting for its own original", async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo, edit1], day(1))
  const [original, edit, newOriginal] = [sentFile('photo', 'other original'), sentFile('fullSizePhoto', 'other edit'), sentFile('photo', 'other new original')]
  await describe([original, edit], day(1), 2)
  assert.equal(await put(edit, edit.content, 2), 201)
  await describe([photo], day(2))
  assert.equal(await put(original, original.content, 2), 201)
  assert.deepEqual(kept(), ['original', 'other edit', 'other original'])
  await describe([newOriginal], day(2), 2)
  await store([photo, video], day(3))
  assert.deepEqual(kept(), ['original', 'other edit', 'other original', 'video'])
})

test('a reverted Live Photo keeps its edits, a late one too, until both originals are stored', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  save('edits', 'edit')
  await store([edit1, changes1], day(1))
  await describe([edit1, changes1, editedVideo], day(2))
  await describe([photo, video], day(3))
  assert.equal(await put(photo), 201)
  assert.equal(await put(editedVideo), 201)
  assert.deepEqual(kept(), ['changes 1', 'edit 1', 'edited video', 'original'])
  assert.equal(await put(video), 201)
  assert.deepEqual(kept(), ['original', 'video'])
})

test('a revert that leaves out an original keeps the edit of it until that original is stored', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  save('edits', 'edit')
  await describe([photo, sentFile('pairedVideo', 'never sent')], day(1))
  await store([photo, video], day(1))
  const other = sentFile('pairedVideo', 'other video')
  await describe([other], day(1), 2)
  assert.equal(await put(other, other.content, 2), 201)
  await store([edit1, changes1, editedVideo], day(2))
  assert.deepEqual(kept(), ['changes 1', 'edit 1', 'edited video', 'other video'])
  save('livePhotoVideos', false)
  await store([photo], day(3))
  assert.deepEqual(kept(), ['edited video', 'original', 'other video'])
  await store([photo, video], day(4))
  assert.deepEqual(kept(), ['original', 'other video', 'video'])
})

test('an edit that arrives after its revert is not kept once the original is stored', async (t) => {
  const { save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo], day(1))
  await describe([photo, edit1], day(2))
  await describe([photo], day(3))
  assert.equal(await put(edit1), 201)
  assert.deepEqual(kept(), ['original'])
})

test('a description without the edit is no revert when its time is not newer, or while edits are not backed up', async (t) => {
  for (const [modifiedAt, edits] of [[day(2), 'both'], [null, 'both'], [day(1), 'both'], [day(3), 'original']] as const) {
    const { save, store, describe, put, kept } = await setUp(t)
    save('keepOlderEdits', false)
    await store([edit1], day(2))
    save('edits', edits)
    await describe([photo], modifiedAt)
    save('edits', 'both')
    assert.equal(await put(photo), 201)
    await describe([photo], modifiedAt)
    assert.deepEqual(kept(), ['edit 1', 'original'], `${modifiedAt} ${edits}`)
  }
})

test('a reverted edit is removed only if the settings say so when the original is stored', async (t) => {
  for (const [key, value] of [['keepOlderEdits', true], ['edits', 'original']] as const) {
    const { save, store, describe, put, kept } = await setUp(t)
    save('keepOlderEdits', false)
    await store([edit1], day(1))
    await describe([photo], day(2))
    save(key, value)
    assert.equal(await put(photo), 201)
    await describe([photo], day(3))
    assert.deepEqual(kept(), ['edit 1', 'original'])
    save('keepOlderEdits', false)
    save('edits', 'both')
    assert.deepEqual(kept(), ['edit 1', 'original'])
    await store([photo, video], day(3))
    assert.deepEqual(kept(), ['original', 'video'])
  }
})

test('only a description that is not behind brings a reverted edit back', async (t) => {
  for (const [modifiedAt, expected] of [[day(3), ['edit 1', 'original']], [day(1), ['original']]] as const) {
    const { save, store, describe, put, kept } = await setUp(t)
    save('keepOlderEdits', false)
    await store([edit1], day(1))
    await describe([photo], day(2))
    await describe([photo, edit1], modifiedAt)
    assert.equal(await put(photo), 201)
    assert.deepEqual(kept(), expected)
  }
})

test('after a revert a new edit is stored, and so is an old one that is sent again', async (t) => {
  const { save, store, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo, edit1], day(1))
  await store([photo, edit2], day(2))
  await store([photo], day(3))
  assert.deepEqual(kept(), ['original'])
  await store([photo, edit1], day(1))
  assert.deepEqual(kept(), ['edit 1', 'original'])
  await store([photo, edit2], day(4))
  assert.deepEqual(kept(), ['edit 2', 'original'])
  await store([photo, edit3], day(5))
  assert.deepEqual(kept(), ['edit 3', 'original'])
})

test('a revert answers once its files are deleted, or logged when they cannot be', async (t) => {
  const { db, photosDir, save, store, describe } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo, edit1], day(1))
  const path = join(photosDir, db.prepare('SELECT path FROM asset_files WHERE id = 2').get()?.path as string)
  rmSync(path)
  mkdirSync(path)
  const log = t.mock.method(process.stderr, 'write', () => true)
  await describe([photo], day(2))
  assert.ok(String(log.mock.calls[0].arguments[0]).startsWith(`Couldn't delete ${path}, which an edit or a revert replaced. `))
})

test('when the reverted edit cannot be marked as removed, it stays and the description is not saved', async (t) => {
  t.mock.method(process.stderr, 'write', () => true)
  const { db, save, store, describe, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo, edit1], day(1))
  db.exec(`CREATE TRIGGER refuse BEFORE UPDATE OF removed_at ON asset_files WHEN NEW.removed_at > 0 BEGIN SELECT RAISE(ABORT, 'refused'); END`)
  await assert.rejects(describe([photo], day(2)))
  assert.deepEqual(kept(), ['edit 1', 'original'])
  assert.equal(db.prepare('SELECT modified_at FROM assets').get()?.modified_at, Date.parse(day(1)))
})

test('a reverted edit sent again while its old file is being deleted is stored', async (t) => {
  const { photosDir, save, store, describe, put, kept } = await setUp(t)
  save('keepOlderEdits', false)
  await store([photo, edit1], day(1))
  const { deleting, resume } = holdDeletes(t, photosDir)
  const revert = describe([photo], day(2))
  await Promise.race([deleting, revert])
  await describe([photo, edit1], day(3))
  const again = put(edit1)
  await Promise.race([again, setTimeout(200)])
  resume()
  await revert
  assert.equal(await again, 201)
  assert.deepEqual(kept(), ['edit 1', 'original'])
})

test('a reverted edit that is stored again before its delete has its turn stays', async (t) => {
  const checking = Promise.withResolvers<void>()
  const finishCheck = Promise.withResolvers<void>()
  let isHeld = false
  const { db, photosDir, save, store, describe, put, kept } = await setUp(t, async () => {
    if (isHeld) {
      isHeld = false
      checking.resolve()
      await finishCheck.promise
    }
    return Infinity
  })
  save('keepOlderEdits', false)
  await store([photo], day(1))
  await describe([edit2], day(1), 2)
  await put(edit2, edit2.content, 2)
  await describe([edit3], day(2), 2)
  await describe([photo, edit1], day(2))

  isHeld = true
  const slow = put(edit1)
  await checking.promise
  assert.equal(await put(edit1), 201)
  const { deleting, resume } = holdDeletes(t, photosDir)
  const other = put(edit3, edit3.content, 2)
  await Promise.race([deleting, other])
  finishCheck.resolve()
  await setTimeout(200)
  const revert = describe([photo], day(3))
  await t.waitFor(() => assert.equal(db.prepare('SELECT count(*) AS n FROM asset_files WHERE removed_at IS NOT NULL AND asset_id = 1').get()?.n, 1), { timeout: 20_000 })
  await describe([photo, edit1], day(4))
  resume()
  assert.deepEqual(await Promise.all([other, slow]), [201, 201])
  await revert
  assert.deepEqual(kept(), ['edit 1', 'edit 3', 'original'])
})
