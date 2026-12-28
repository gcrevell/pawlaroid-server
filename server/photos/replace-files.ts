import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'
import { messageOf } from '../message-of.ts'
import { accountSetting } from '../settings/stored-settings.ts'
import { deleteMetadataOf } from './write-metadata.ts'

type FileType = AssetFields['files'][number]['type']

interface Photo {
  userId: number
  assetId: number
}

interface StoredFile {
  id: number
  type: FileType
  path: string
  declaredAt: number
}

// The declared_at of a file that only a device behind the others has described. It ranks below every real time.
export const outdated = 0

export const originalOf = new Map<FileType, FileType | null>([
  ['fullSizePhoto', 'photo'],
  ['fullSizeVideo', 'video'],
  ['fullSizePairedVideo', 'pairedVideo'],
  ['adjustmentData', null],
])

// Marks a file as stored and what that replaces as removed, in one transaction, and returns the paths to delete.
export function markStored(db: DatabaseSync, photo: Photo, fileId: number, size: number, now: number): string[] {
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE asset_files SET size = ?, stored_at = ? WHERE id = ?').run(size, now, fileId)
    const replaced = replacedBy(db, photo, fileId)
    for (const { id } of replaced) db.prepare('UPDATE asset_files SET removed_at = ? WHERE id = ?').run(now, id)
    const reverted = removeReverted(db, photo, now)
    db.exec('COMMIT')
    return [...replaced.map(({ path }) => path), ...reverted]
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

// Marks every edit of a photo as reverted, inside the caller's transaction, and returns the paths to delete.
export function revertEdits(db: DatabaseSync, photo: Photo, now: number): string[] {
  if (accountSetting(db, photo.userId, 'edits') === 'original') return []
  db.prepare(`
    UPDATE asset_files SET reverted_at = ? WHERE asset_id = ? AND type IN (SELECT value FROM json_each(?)) AND removed_at IS NULL
  `).run(now, photo.assetId, JSON.stringify([...originalOf.keys()]))
  return removeReverted(db, photo, now)
}

// Call this in a turn, so no file is stored meanwhile. An upload in an earlier turn may have stored one of them again.
export async function deleteRemoved(db: DatabaseSync, photosDir: string, paths: string[]): Promise<void> {
  for (const path of paths) {
    const file = join(photosDir, path)
    try {
      const stored = db.prepare('SELECT 1 FROM asset_files WHERE path = ? AND stored_at IS NOT NULL AND removed_at IS NULL').get(path)
      if (stored) continue
      await rm(file, { force: true })
      await deleteMetadataOf(db, photosDir, path)
    } catch (err) {
      process.stderr.write(`Couldn't delete ${file}, which an edit or a revert replaced. ${messageOf(err)}\n`)
    }
  }
}

function removeReverted(db: DatabaseSync, { userId, assetId }: Photo, now: number): string[] {
  if (!replacesEdits(db, userId)) return []
  // The newest description can leave out an original, so an edit stays while it may be the only copy.
  const removed = db.prepare(`
    UPDATE asset_files SET removed_at = :now
    WHERE asset_id = :assetId AND reverted_at IS NOT NULL AND stored_at IS NOT NULL AND removed_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM asset_files AS wanted WHERE wanted.asset_id = :assetId AND wanted.stored_at IS NULL
        AND wanted.declared_at = (SELECT max(declared_at) FROM asset_files WHERE asset_id = :assetId)
    ) AND (type = 'adjustmentData' OR EXISTS (
      SELECT 1 FROM asset_files AS original WHERE original.asset_id = :assetId AND original.type = :originalOf ->> asset_files.type
        AND original.stored_at IS NOT NULL AND original.removed_at IS NULL
    ))
    RETURNING path
  `).all({ assetId, now, originalOf: JSON.stringify(Object.fromEntries(originalOf)) }) as { path: string }[]
  return removed.map(({ path }) => path)
}

function replacedBy(db: DatabaseSync, { userId, assetId }: Photo, fileId: number): StoredFile[] {
  const { newest } = db.prepare('SELECT max(declared_at) AS newest FROM asset_files WHERE asset_id = ?').get(assetId) as { newest: number }
  const stored = db.prepare(`
    SELECT id, type, path, declared_at AS declaredAt FROM asset_files WHERE asset_id = ? AND stored_at IS NOT NULL AND removed_at IS NULL
  `).all(assetId) as unknown as StoredFile[]
  const edit = stored.find(({ id }) => id === fileId)
  if (!edit || !originalOf.has(edit.type) || edit.declaredAt === outdated) return []

  const replacesOlder = replacesEdits(db, userId)
  const replacesOriginal = accountSetting(db, userId, 'edits') === 'edit'
  // Uploads finish in any order, so an edit that isn't in the newest description replaces nothing, and may be replaced already.
  if (edit.declaredAt < newest) {
    const isReplaced = stored.some(({ type, declaredAt }) => type === edit.type && declaredAt > edit.declaredAt)
    return replacesOlder && isReplaced ? [edit] : []
  }
  return stored.filter(({ type, declaredAt }) => (
    type === edit.type ? replacesOlder && declaredAt < edit.declaredAt : replacesOriginal && type === originalOf.get(edit.type)
  ))
}

function replacesEdits(db: DatabaseSync, userId: number): boolean {
  return accountSetting(db, userId, 'edits') !== 'original' && !accountSetting(db, userId, 'keepOlderEdits')
}
