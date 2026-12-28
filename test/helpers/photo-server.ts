import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import fsPromises from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import type { TestContext } from 'node:test'
import type { AssetFields } from '../../server/api/asset-fields.ts'
import { v1Routes } from '../../server/api/v1/routes.ts'
import { openPhotosDir } from '../../server/photos/photos-dir.ts'
import type { SettingKey } from '../../server/settings/setting-definitions.ts'
import { storeSettings, type SettingValue } from '../../server/settings/stored-settings.ts'
import { addDevice, addDeviceSession } from './add-device.ts'
import { startApp } from './start-app.ts'

export type SentFile = AssetFields['files'][number] & { content: string }

export function sentFile(type: SentFile['type'], content: string, originalFilename = 'IMG_1234.HEIC'): SentFile {
  return { type, originalFilename, uti: 'public.heic', size: content.length, sha256: createHash('sha256').update(content).digest('hex'), content }
}

const details = {
  originalFilename: 'IMG_1234.HEIC', mediaType: 'image', mediaSubtypes: 0, burstId: null, burstSelection: 0, representsBurst: false,
  takenAt: '2026-12-06T18:20:00-06:00', modifiedAt: null, location: null, width: null, height: null, durationMs: null, favorite: false, hidden: false,
}

// A server with a paired phone, which stores its photos in a folder of its own.
export async function startPhotoServer(t: TestContext) {
  const photosDir = mkdtempSync(join(tmpdir(), 'pawlaroid-metadata-'))
  openPhotosDir(photosDir)
  const app = await startApp({ routes: v1Routes, photosDir, now: () => 1000, freeBytes: () => Promise.resolve(Infinity) })
  t.after(async () => {
    await app.close()
    rmSync(photosDir, { recursive: true, force: true })
  })
  const { db } = app
  db.exec(`INSERT INTO users (id, username, is_admin, created_at) VALUES (1, 'alex', 1, 0)`)
  const headers = { Authorization: `Bearer ${addDeviceSession(db, 1, addDevice(db, 1), 0)}` }
  const save = (key: SettingKey, value: SettingValue) => storeSettings(db, 1, [{ key, value }], 0)

  const describe = async (files: SentFile[], changes: Record<string, unknown> = {}, photo = 1) => {
    const res = await fetch(`${app.base}/api/v1/assets`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...details, cloudId: `cloud-${photo}`, localId: `local-${photo}`, ...changes, files }),
    })
    assert.ok(res.ok)
    return (await res.json() as { asset: { id: number } }).asset.id
  }
  const put = async (id: number, { sha256, content }: SentFile) =>
    (await fetch(`${app.base}/api/v1/assets/${id}/files/${sha256}`, { method: 'PUT', headers, body: content })).status
  const store = async (files: SentFile[], changes?: Record<string, unknown>, photo?: number) => {
    const id = await describe(files, changes, photo)
    for (const file of files) assert.equal(await put(id, file), 201)
    return id
  }

  const files = () => readdirSync(photosDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => relative(photosDir, join(entry.parentPath, entry.name))).sort()
  const read = (path: string) => readFileSync(join(photosDir, path), 'utf8')
  const write = (path: string, text: string | Uint8Array) => writeFileSync(join(photosDir, path), text)
  return { base: app.base, headers, db, photosDir, save, describe, put, store, files, read, write }
}

// Runs before each file is moved into place, and can hold it or fail it.
export function onRename(t: TestContext, before: (path: string) => void | Promise<void>): void {
  const { rename } = fsPromises
  t.mock.method(fsPromises, 'rename', async (from: string, to: string) => {
    await before(to)
    await rename(from, to)
  })
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
}

// Collects what's logged instead of showing it.
export function logOf(t: TestContext): string[] {
  const lines: string[] = []
  t.mock.method(process.stderr, 'write', (line: string) => lines.push(line) > 0)
  return lines
}
