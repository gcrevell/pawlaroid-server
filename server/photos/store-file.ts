import { mkdir, open, rename, rm } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { AppContext } from '../api/app-context.ts'
import { HttpError } from '../api/http-error.ts'
import { receiveFile } from './receive-file.ts'
import { deleteRemoved, markStored } from './replace-files.ts'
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

type StoreContext = Pick<AppContext, 'db' | 'photosDir' | 'now' | 'freeBytes'>

const spareBytes = 1024 ** 3

export async function storeFile(req: IncomingMessage, wanted: WantedFile, context: StoreContext): Promise<{ isNew: boolean }> {
  try {
    return await storeWantedFile(req, wanted, context)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOSPC') throw err
    throw refusal(507, 'The disk that holds your photos is full. Free up some space on it, then try again.', 'disk_full')
  }
}

async function storeWantedFile(req: IncomingMessage, wanted: WantedFile, context: StoreContext): Promise<{ isNew: boolean }> {
  const { db, photosDir, freeBytes } = context
  const { id, size, storedAt } = findFile(db, wanted)
  if (storedAt !== null) return { isNew: false }
  checkLength(req, size)
  if (await freeBytes(photosDir) < size + spareBytes) {
    throw refusal(507, 'The disk that holds your photos needs more free room for this file. Free up some space on it, then try again.', 'not_enough_space')
  }
  reservePath(db, photosDir, id)
  const received = await receiveFile(req, photosDir, { size, sha256: wanted.sha256 })
  try {
    return await inTurn(() => placeFile(received, size, wanted, context))
  } finally {
    await rm(received, { force: true })
  }
}

// Never call this from inside a turn, which would wait for itself.
export async function deleteInTurn({ db, photosDir }: Pick<AppContext, 'db' | 'photosDir'>, paths: string[]): Promise<void> {
  if (paths.length > 0) await inTurn(() => deleteRemoved(db, photosDir, paths))
}

let lastTurn: Promise<unknown> = Promise.resolve()

// Files are placed and deleted one at a time, so two uploads with the same bytes never both take the same missing file.
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const turn = lastTurn.then(run)
  lastTurn = turn.catch(() => {})
  return turn
}

async function placeFile(received: string, size: number, wanted: WantedFile, { db, photosDir, now }: StoreContext): Promise<{ isNew: boolean }> {
  const { id, storedAt } = findFile(db, wanted)
  if (storedAt !== null) return { isNew: false }
  const path = join(photosDir, reservePath(db, photosDir, id))
  const folder = dirname(path)
  const firstMade = await mkdir(folder, { recursive: true })
  await rename(received, path)
  await syncFolder(folder)
  if (firstMade !== undefined) await syncParents(folder, firstMade)
  // If this fails, the file stays: SQLite can report an error for a change that it still has after a crash.
  const removed = markStored(db, wanted, id, size, now())
  await deleteRemoved(db, photosDir, removed)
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

// A new folder can be lost in a power cut until its parent is synced.
async function syncParents(lastMade: string, firstMade: string): Promise<void> {
  for (let made = lastMade; made.length >= firstMade.length; made = dirname(made)) await syncFolder(dirname(made))
}

async function syncFolder(path: string): Promise<void> {
  const folder = await open(path, 'r')
  try {
    await folder.sync()
  } catch (err) {
    // A system answers with one of these when its file system can't sync folders.
    if (!['EINVAL', 'EBADF'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err
  } finally {
    await folder.close()
  }
}
