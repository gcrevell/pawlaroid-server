import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { serverSetting } from '../settings/stored-settings.ts'
import { metadataFormats } from './metadata-formats.ts'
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
  const { base, path } = asset.pathBase === null ? freeBase(db, photosDir, asset, file) : freePath(db, photosDir, asset.id, asset.pathBase, file)
  db.prepare('UPDATE assets SET path_base = ? WHERE id = ?').run(base, asset.id)
  db.prepare('UPDATE asset_files SET path = ? WHERE id = ?').run(path, fileId)
  return path
}

function freeBase(db: DatabaseSync, photosDir: string, asset: AssetRow, file: PathFile) {
  const filled = fillTemplate(serverSetting(db, 'photoPath'), asset, { id: asset.userId, username: asset.username })
  const { isNameFree, isPathFree } = freeChecks(db, photosDir, asset.id)
  for (let number = 1; ; number += 1) {
    const base = numbered(filled, number)
    const path = filePath(base, file)
    // A metadata file that's already there is about something else, like another camera's IMG_1234.
    if (isNameFree(base) && isPathFree(path) && !hasMetadata(photosDir, base)) return { base, path }
  }
}

function freePath(db: DatabaseSync, photosDir: string, assetId: number, base: string, file: PathFile) {
  const { isPathFree } = freeChecks(db, photosDir, assetId)
  for (let number = 1; ; number += 1) {
    const path = filePath(base, file, number)
    if (isPathFree(path)) return { base, path }
  }
}

// A name is a path without its extension. Only one asset can use a name, so files with the same name always belong together.
function freeChecks(db: DatabaseSync, photosDir: string, assetId: number) {
  // The character after . is /, so the range is every path that starts with the name and a period.
  const otherWithName = db.prepare(`
    SELECT 1 FROM assets WHERE path_base = :name AND id != :assetId
    UNION ALL
    SELECT 1 FROM asset_files
    WHERE path > :name || '.' AND path < :name || '/' AND instr(substr(path, length(:name) + 2), '.') = 0 AND asset_id != :assetId
  `)
  const fileWithPath = db.prepare('SELECT 1 FROM asset_files WHERE path = ?')
  const isNameFree = (name: string) => !otherWithName.get({ name, assetId })
  const isPathFree = (path: string) =>
    isNameFree(path.slice(0, path.lastIndexOf('.'))) && !fileWithPath.get(path) && !isOnDisk(photosDir, path) && !hasMetadata(photosDir, path)
  return { isNameFree, isPathFree }
}

function hasMetadata(photosDir: string, path: string): boolean {
  return Object.keys(metadataFormats).some((extension) => isOnDisk(photosDir, `${path}.${extension}`))
}

function isOnDisk(photosDir: string, path: string): boolean {
  return lstatSync(join(photosDir, path), { throwIfNoEntry: false }) !== undefined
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
