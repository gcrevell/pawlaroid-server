import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { serverSetting } from '../settings/stored-settings.ts'
import { filePath, fillTemplate, numbered, type PathAsset, type PathFile } from './photo-path.ts'

type FileRow = PathFile & { assetId: number, path: string | null }
type AssetRow = PathAsset & { userId: number, username: string, pathBase: string | null }

// Call this outside a transaction, so the path is committed before any of the file is written.
export function reservePath(db: DatabaseSync, photosDir: string, fileId: number): string {
  db.exec('BEGIN')
  try {
    const file = findFile(db, fileId)
    const path = file.path ?? claimPath(db, photosDir, fileId, file)
    db.exec('COMMIT')
    return path
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

function claimPath(db: DatabaseSync, photosDir: string, fileId: number, file: FileRow): string {
  const asset = findAsset(db, file.assetId)
  const { base, path } = asset.pathBase === null ? freeBase(db, photosDir, asset, file) : freePath(db, photosDir, asset.pathBase, file)
  db.prepare('UPDATE assets SET path_base = ? WHERE id = ?').run(base, asset.id)
  db.prepare('UPDATE asset_files SET path = ? WHERE id = ?').run(path, fileId)
  return path
}

function freeBase(db: DatabaseSync, photosDir: string, asset: AssetRow, file: PathFile) {
  const filled = fillTemplate(serverSetting(db, 'photoPath'), asset, { id: asset.userId, username: asset.username })
  const assetWithBase = db.prepare('SELECT 1 FROM assets WHERE path_base = ?')
  const isFree = freePathCheck(db, photosDir)
  for (let number = 1; ; number += 1) {
    const base = numbered(filled, number)
    const path = filePath(base, file)
    if (!assetWithBase.get(base) && isFree(path)) return { base, path }
  }
}

function freePath(db: DatabaseSync, photosDir: string, base: string, file: PathFile) {
  const isFree = freePathCheck(db, photosDir)
  for (let number = 1; ; number += 1) {
    const path = filePath(base, file, number)
    if (isFree(path)) return { base, path }
  }
}

function freePathCheck(db: DatabaseSync, photosDir: string): (path: string) => boolean {
  const fileWithPath = db.prepare('SELECT 1 FROM asset_files WHERE path = ?')
  return (path) => !fileWithPath.get(path) && !lstatSync(join(photosDir, path), { throwIfNoEntry: false })
}

function findFile(db: DatabaseSync, id: number): FileRow {
  return db.prepare(`
    SELECT asset_id AS assetId, type, original_filename AS originalFilename, uti, path FROM asset_files WHERE id = ?
  `).get(id) as unknown as FileRow
}

function findAsset(db: DatabaseSync, id: number): AssetRow {
  return db.prepare(`
    SELECT assets.id, original_filename AS originalFilename, taken_at AS takenAt, taken_offset_minutes AS takenOffsetMinutes,
      assets.created_at AS createdAt, path_base AS pathBase, user_id AS userId, username
    FROM assets JOIN users ON users.id = assets.user_id
    WHERE assets.id = ?
  `).get(id) as unknown as AssetRow
}
