import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'
import { messageOf } from '../message-of.ts'
import { accountSetting } from '../settings/stored-settings.ts'
import { outdated } from './declare-asset.ts'

type FileType = AssetFields['files'][number]['type']

interface StoredFile {
  id: number
  type: FileType
  path: string
  declaredAt: number
}

const originalOf = new Map<FileType, FileType | null>([
  ['fullSizePhoto', 'photo'],
  ['fullSizeVideo', 'video'],
  ['fullSizePairedVideo', 'pairedVideo'],
  ['adjustmentData', null],
])

// Marks a file as stored and what it replaces as removed, in one transaction, and returns the paths to delete.
export function markStored(db: DatabaseSync, fileId: number, size: number, now: number): string[] {
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE asset_files SET size = ?, stored_at = ? WHERE id = ?').run(size, now, fileId)
    const replaced = replacedBy(db, fileId)
    for (const { id } of replaced) db.prepare('UPDATE asset_files SET removed_at = ? WHERE id = ?').run(now, id)
    db.exec('COMMIT')
    return replaced.map(({ path }) => path)
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

// Call this in the turn that removed the files. Later, a path can hold a file that was uploaded again.
export async function deleteReplaced(photosDir: string, paths: string[]): Promise<void> {
  for (const path of paths) {
    const file = join(photosDir, path)
    try {
      await rm(file, { force: true })
    } catch (err) {
      process.stderr.write(`Couldn't delete ${file}, which an edit replaced. ${messageOf(err)}\n`)
    }
  }
}

function replacedBy(db: DatabaseSync, fileId: number): StoredFile[] {
  const { userId, assetId, newest } = db.prepare(`
    SELECT user_id AS userId, assets.id AS assetId, (SELECT max(declared_at) FROM asset_files WHERE asset_id = assets.id) AS newest
    FROM asset_files JOIN assets ON assets.id = asset_id WHERE asset_files.id = ?
  `).get(fileId) as { userId: number, assetId: number, newest: number }
  const stored = db.prepare(`
    SELECT id, type, path, declared_at AS declaredAt FROM asset_files WHERE asset_id = ? AND stored_at IS NOT NULL AND removed_at IS NULL
  `).all(assetId) as unknown as StoredFile[]
  const edit = stored.find(({ id }) => id === fileId)
  if (!edit || !originalOf.has(edit.type) || edit.declaredAt === outdated) return []

  const edits = accountSetting(db, userId, 'edits')
  const replacesEdits = edits !== 'original' && !accountSetting(db, userId, 'keepOlderEdits')
  const replacesOriginal = edits === 'edit'
  // Uploads finish in any order, so an edit that isn't in the newest description replaces nothing, and may be replaced already.
  if (edit.declaredAt < newest) {
    const isReplaced = stored.some(({ type, declaredAt }) => type === edit.type && declaredAt > edit.declaredAt)
    return replacesEdits && isReplaced ? [edit] : []
  }
  return stored.filter(({ type, declaredAt }) => (
    type === edit.type ? replacesEdits && declaredAt < edit.declaredAt : replacesOriginal && type === originalOf.get(edit.type)
  ))
}
