import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { storeSettings } from '../server/settings/stored-settings.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const gibibyte = 1024 ** 3
const photo = { type: 'photo', originalFilename: 'IMG_1234.HEIC', uti: 'public.heic', size: 9, sha256: 'aa'.repeat(32) }
const pairedVideo = { type: 'pairedVideo', originalFilename: 'IMG_1234.MOV', uti: 'com.apple.quicktime-movie', size: 20, sha256: 'bb'.repeat(32) }
const edit = { type: 'fullSizePhoto', originalFilename: 'FullSizeRender.heic', uti: 'public.heic', size: 8, sha256: 'cc'.repeat(32) }
const newerEdit = { ...edit, sha256: 'dd'.repeat(32) }

type SentFile = typeof photo

interface Answer {
  status: number
  body: { asset: { id: number }, missing: { type: string, sha256: string }[] }
}

interface Phone {
  app: StartedApp
  clock: { t: number }
  send: (files: SentFile[], headers?: Record<string, string>) => Promise<Response>
  describe: (files: SentFile[]) => Promise<Answer>
}

async function withPhone(run: (phone: Phone) => Promise<void>): Promise<void> {
  const clock = { t: 0 }
  const app = await startApp({ routes: v1Routes, now: () => clock.t })
  try {
    await createAccount(app)
    storeSettings(app.db, 1, [{ key: 'metadataFormat', value: 'off' }], 0)
    const { id } = app.db.prepare('SELECT id FROM users').get() as { id: number }
    const token = addDeviceSession(app.db, id, addDevice(app.db, id), 0)
    const send: Phone['send'] = (files, headers = { Authorization: `Bearer ${token}` }) => fetch(`${app.base}/api/v1/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        cloudId: 'cloud-1', localId: 'local-1', originalFilename: 'IMG_1234.HEIC', mediaType: 'image', mediaSubtypes: 8,
        burstId: null, burstSelection: 0, representsBurst: false, takenAt: null, modifiedAt: null, location: null,
        width: 4032, height: 3024, durationMs: null, favorite: false, hidden: false, files,
      }),
    })
    const describe: Phone['describe'] = async (files) => {
      const res = await send(files)
      return { status: res.status, body: await res.json() as Answer['body'] }
    }
    await run({ app, clock, send, describe })
  } finally {
    await app.close()
  }
}

function named(...files: SentFile[]) {
  return files.map(({ type, sha256 }) => ({ type, sha256 }))
}

function setFile(app: StartedApp, { sha256 }: SentFile, storedAt: number, removedAt: number | null, path: string): void {
  app.db.prepare('UPDATE asset_files SET stored_at = ?, removed_at = ?, path = ? WHERE sha256 = ?').run(storedAt, removedAt, path, Buffer.from(sha256, 'hex'))
}

function fileRows(app: StartedApp) {
  return app.db.prepare(`
    SELECT lower(hex(sha256)) AS sha256, original_filename, size, path, declared_at, stored_at, removed_at FROM asset_files ORDER BY id
  `).all().map((row) => ({ ...row }))
}

function count(app: StartedApp, table: 'assets' | 'asset_files'): unknown {
  return app.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n
}

test('a new Live Photo gets 201 with both files missing, in the order sent', () => withPhone(async ({ app, describe }) => {
  const { status, body } = await describe([pairedVideo, photo])
  assert.equal(status, 201)
  const { id } = app.db.prepare('SELECT id FROM assets').get() as { id: number }
  assert.deepEqual(body, { asset: { id }, missing: named(pairedVideo, photo) })
}))

test('describing a photo again gets 200, and leaves out the file stored by then', () => withPhone(async ({ app, describe }) => {
  const first = await describe([photo, pairedVideo])
  setFile(app, photo, 5, null, '1/IMG_1234.HEIC')
  assert.deepEqual(await describe([photo, pairedVideo]), { status: 200, body: { asset: first.body.asset, missing: named(pairedVideo) } })
  assert.equal(count(app, 'asset_files'), 2)
}))

test('a new edit is missing while the original is not, and the last edit keeps its row and its older declared_at', () => withPhone(async ({ app, clock, describe }) => {
  await describe([photo, edit])
  setFile(app, photo, 5, null, '1/IMG_1234.HEIC')
  setFile(app, edit, 5, null, '1/IMG_1234_edited.heic')
  clock.t = 1000
  assert.deepEqual((await describe([photo, newerEdit])).body.missing, named(newerEdit))
  assert.deepEqual(fileRows(app).map(({ sha256, declared_at, stored_at }) => ({ sha256, declared_at, stored_at })), [
    { sha256: photo.sha256, declared_at: 1000, stored_at: 5 },
    { sha256: edit.sha256, declared_at: 0, stored_at: 5 },
    { sha256: newerEdit.sha256, declared_at: 1000, stored_at: null },
  ])
  assert.equal(app.db.prepare('SELECT updated_at FROM assets').get()?.updated_at, 1000)
}))

test('a removed file is missing again, in the same row and with the same path, and one left out stays removed', () => withPhone(async ({ app, clock, describe }) => {
  await describe([photo, edit])
  setFile(app, photo, 5, 6, '1/IMG_1234.HEIC')
  setFile(app, edit, 5, 6, '1/IMG_1234_edited.heic')
  clock.t = 1000
  assert.deepEqual((await describe([photo])).body.missing, named(photo))
  assert.deepEqual(fileRows(app), [
    { sha256: photo.sha256, original_filename: 'IMG_1234.HEIC', size: 9, path: '1/IMG_1234.HEIC', declared_at: 1000, stored_at: null, removed_at: null },
    { sha256: edit.sha256, original_filename: 'FullSizeRender.heic', size: 8, path: '1/IMG_1234_edited.heic', declared_at: 0, stored_at: 5, removed_at: 6 },
  ])
}))

test('a file described differently takes the new name and uti, and the new size only until it is stored', () => withPhone(async ({ app, describe }) => {
  const details = () => ({ ...app.db.prepare('SELECT original_filename, uti, size FROM asset_files').get() })
  await describe([photo])
  await describe([{ ...photo, size: 10 }])
  assert.deepEqual(details(), { original_filename: 'IMG_1234.HEIC', uti: 'public.heic', size: 10 })
  setFile(app, photo, 5, null, '1/IMG_1234.HEIC')
  await describe([{ ...photo, originalFilename: 'Beach.JPG', uti: 'public.jpeg', size: 11 }])
  assert.deepEqual(details(), { original_filename: 'Beach.JPG', uti: 'public.jpeg', size: 10 })
}))

test('a file over the limit gets 413 and saves nothing, and one exactly at the limit is allowed', () => withPhone(async ({ app, send, describe }) => {
  storeSettings(app.db, 1, [{ key: 'maxFileSizeBytes', value: gibibyte }], 0)
  const res = await send([photo, { ...pairedVideo, size: gibibyte + 1 }])
  assert.equal(res.status, 413)
  assert.deepEqual(await res.json(), {
    error: 'IMG_1234.MOV is bigger than this server allows. An admin can raise the limit with the Largest file setting.',
    code: 'file_too_large',
  })
  assert.equal(count(app, 'assets'), 0)
  assert.equal((await describe([photo, { ...pairedVideo, size: gibibyte }])).status, 201)
}))

test('a file that cannot be saved leaves no asset behind, and the next try works', () => withPhone(async ({ app, send, describe }) => {
  app.db.exec(`CREATE TRIGGER refuse_videos BEFORE INSERT ON asset_files WHEN NEW.type = 'pairedVideo' BEGIN SELECT RAISE(ABORT, 'refused'); END`)
  assert.equal((await send([photo, pairedVideo])).status, 500)
  assert.deepEqual([count(app, 'assets'), count(app, 'asset_files')], [0, 0])
  app.db.exec('DROP TRIGGER refuse_videos')
  assert.equal((await describe([photo, pairedVideo])).status, 201)
}))

test('a cookie gets 403 device_token_required and saves nothing', () => withPhone(async ({ app, send }) => {
  const res = await send([photo], { Cookie: `pawlaroid_session=${sessionToken(await signIn(app))}` })
  assert.equal(res.status, 403)
  assert.equal((await res.json() as { code: string }).code, 'device_token_required')
  assert.equal(count(app, 'assets'), 0)
}))
