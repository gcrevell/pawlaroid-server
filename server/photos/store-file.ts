import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { AppContext } from '../api/app-context.ts'
import { HttpError } from '../api/http-error.ts'
import { receiveFile } from './receive-file.ts'
import { reservePath } from './reserve-path.ts'

export interface WantedFile {
  userId: number
  assetId: number
  sha256: string
}

interface FileRow {
  id: number
  size: number
  storedAt: number | null
}

type StoreContext = Pick<AppContext, 'db' | 'photosDir' | 'now'>

export async function storeFile(req: IncomingMessage, wanted: WantedFile, context: StoreContext): Promise<{ isNew: boolean }> {
  const { db, photosDir } = context
  const { id, size, storedAt } = findFile(db, wanted)
  if (storedAt !== null) return { isNew: false }
  checkLength(req, size)
  reservePath(db, photosDir, id)
  const received = await receiveFile(req, photosDir, { size, sha256: wanted.sha256 })
  try {
    return placeFile(received, size, wanted, context)
  } finally {
    await rm(received, { force: true })
  }
}

// Other requests can change the rows while the body arrives, so this looks again.
// It never awaits, so nothing can change between that look, the rename and stored_at.
function placeFile(received: string, size: number, wanted: WantedFile, { db, photosDir, now }: StoreContext): { isNew: boolean } {
  const { id, storedAt } = findFile(db, wanted)
  if (storedAt !== null) return { isNew: false }
  const path = join(photosDir, reservePath(db, photosDir, id))
  mkdirSync(dirname(path), { recursive: true })
  renameSync(received, path)
  try {
    syncFolder(dirname(path))
    db.prepare('UPDATE asset_files SET size = ?, stored_at = ? WHERE id = ?').run(size, now(), id)
  } catch (err) {
    rmSync(path, { force: true })
    throw err
  }
  return { isNew: true }
}

function findFile(db: DatabaseSync, { userId, assetId, sha256 }: WantedFile): FileRow {
  if (!db.prepare('SELECT 1 FROM assets WHERE id = ? AND user_id = ?').get(assetId, userId)) {
    throw refusal(404, "This account doesn't have that photo.", 'asset_not_found')
  }
  // Two types can have the same bytes, so the ones still missing come first.
  const file = db.prepare(`
    SELECT id, size, stored_at AS storedAt FROM asset_files
    WHERE asset_id = ? AND lower(hex(sha256)) = ? AND removed_at IS NULL
    ORDER BY stored_at IS NOT NULL, id LIMIT 1
  `).get(assetId, sha256) as FileRow | undefined
  if (!file) throw refusal(404, "The photo's description doesn't list this file.", 'file_not_declared')
  return file
}

function checkLength(req: IncomingMessage, size: number): void {
  const length = req.headers['content-length']
  if (length === undefined) throw refusal(411, 'Send the size of the file in a Content-Length header.', 'length_required')
  if (Number(length) !== size) throw refusal(400, "The file's size isn't its declared size.", 'size_mismatch')
}

function refusal(status: number, message: string, code: string): HttpError {
  return new HttpError(status, message, { Connection: 'close' }, code)
}

function syncFolder(path: string): void {
  const folder = openSync(path, 'r')
  try {
    fsyncSync(folder)
  } finally {
    closeSync(folder)
  }
}
