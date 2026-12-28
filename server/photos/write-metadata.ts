import { createHash, randomUUID } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { messageOf } from '../message-of.ts'
import { serverSetting } from '../settings/stored-settings.ts'
import type { Written } from './merge-xmp.ts'
import { metadataFormats, type MetadataFormat } from './metadata-formats.ts'
import { photoMetadata, type PhotoMetadata } from './photo-metadata.ts'
import { incomingDir } from './photos-dir.ts'
import { addedTo, formatOf, oldMetadata, readText, replaceMetadata, rowColumns, writtenIn, type MetadataRow } from './replace-metadata.ts'
import { syncFolder } from './sync-folder.ts'

interface MetadataFile {
  path: string
  // Null when it's for the whole photo.
  fileId: number | null
}

interface OutdatedFile extends MetadataFile {
  format: MetadataFormat
  metadata: PhotoMetadata
  text: string
  sha256: Buffer
}

// Call this in a turn. A failure is only logged, because the photo itself is stored. Returns false when the disk is full.
export async function writeMetadata(db: DatabaseSync, photosDir: string, assetId: number): Promise<boolean> {
  try {
    return await writeOutdated(db, photosDir, assetId)
  } catch (err) {
    log(`Couldn't check the metadata files of photo ${assetId}. ${messageOf(err)} The photo itself is stored.`)
    return !isDiskFull(err as NodeJS.ErrnoException)
  }
}

async function writeOutdated(db: DatabaseSync, photosDir: string, assetId: number): Promise<boolean> {
  const skipped = new Set<string>()
  // The photo can be described again during a write, so what's outdated is checked again after each one.
  const next = () => outdatedMetadata(db, assetId).find(({ path }) => !skipped.has(path))
  for (let file = next(); file; file = next()) {
    try {
      if (!await update(db, photosDir, assetId, file)) skipped.add(file.path)
    } catch (err) {
      log(`Couldn't write ${join(photosDir, file.path)}. ${messageOf(err)} The photo itself is stored.`)
      if (isDiskFull(err as NodeJS.ErrnoException)) return false
      skipped.add(file.path)
    }
  }
  if (skipped.size > 0) return true
  try {
    await replaceMetadata(db, photosDir, assetId, currentPaths(db, assetId))
  } catch (err) {
    log(`Couldn't replace an old metadata file of photo ${assetId}. ${messageOf(err)} Pawlaroid tries again the next time the photo is described or it starts.`)
    return !isDiskFull(err as NodeJS.ErrnoException)
  }
  return true
}

export function needsMetadata(db: DatabaseSync, assetId: number): boolean {
  return outdatedMetadata(db, assetId).length > 0 || oldMetadataOf(db, assetId).length > 0
}

function oldMetadataOf(db: DatabaseSync, assetId: number): MetadataRow[] {
  return oldMetadata(db, assetId, currentPaths(db, assetId))
}

function currentPaths(db: DatabaseSync, assetId: number): string[] {
  const format = serverSetting(db, 'metadataFormat')
  return format === 'off' ? [] : metadataFiles(db, assetId, format).map(({ path }) => path)
}

// SQLite's result code 13 is SQLITE_FULL, and the high bits add detail.
function isDiskFull({ code, errcode = 0 }: { code?: string, errcode?: number }): boolean {
  return code === 'ENOSPC' || (errcode & 0xff) === 13
}

function outdatedMetadata(db: DatabaseSync, assetId: number): OutdatedFile[] {
  const format = serverSetting(db, 'metadataFormat')
  if (format === 'off') return []
  const isUpToDate = db.prepare('SELECT 1 FROM metadata_files WHERE path = ? AND content_sha256 = ?')
  return metadataFiles(db, assetId, format)
    .map((file) => {
      const metadata = photoMetadata(db, assetId, file.fileId)
      const text = metadataFormats[format].write(metadata)
      return { ...file, format, metadata, text, sha256: createHash('sha256').update(text).digest() }
    })
    .filter(({ path, sha256 }) => !isUpToDate.get(path, sha256))
}

function metadataFiles(db: DatabaseSync, assetId: number, format: MetadataFormat): MetadataFile[] {
  const stored = 'asset_id = assets.id AND stored_at IS NOT NULL AND removed_at IS NULL'
  const rows = serverSetting(db, 'metadataScope') === 'photo'
    ? db.prepare(`SELECT path_base || '.${format}' AS path, NULL AS fileId FROM assets WHERE id = ? AND EXISTS (SELECT 1 FROM asset_files WHERE ${stored})`)
    : db.prepare(`
      SELECT path || '.${format}' AS path, asset_files.id AS fileId FROM assets JOIN asset_files ON ${stored}
      WHERE assets.id = ? AND type != 'adjustmentData' ORDER BY asset_files.id
    `)
  return rows.all(assetId) as unknown as MetadataFile[]
}

async function update(db: DatabaseSync, photosDir: string, assetId: number, { path, fileId, format, metadata, text, sha256 }: OutdatedFile): Promise<boolean> {
  const file = join(photosDir, path)
  db.prepare('INSERT INTO metadata_files (asset_id, file_id, path) VALUES (?, ?, ?) ON CONFLICT (path) DO NOTHING').run(assetId, fileId, path)
  const row = db.prepare(`SELECT ${rowColumns} FROM metadata_files WHERE path = ?`).get(path) as unknown as MetadataRow
  if (row.assetId !== assetId) {
    log(`Didn't write a metadata file for photo ${assetId}, because ${file} belongs to photo ${row.assetId}.`)
    return false
  }
  const isThere = lstatSync(file, { throwIfNoEntry: false }) !== undefined
  // A new file starts from the one it replaces, so it has what other apps added there.
  const start = isThere ? row : oldMetadataOf(db, assetId).find((old) => formatOf(old.path) === format)
  const found = start && await readText(join(photosDir, start.path))
  const merged = start && found !== undefined ? metadataFormats[format].merge(found, metadata, writtenIn(start)) : undefined
  if (!merged && isThere) {
    log(`Left ${file} alone, because it isn't ${metadataFormats[format].file} that Pawlaroid can add to. Move or rename it, and Pawlaroid makes its own the next time it starts.`)
    return false
  }
  const written = merged?.written ?? metadata
  const temporary = join(incomingDir(photosDir), randomUUID())
  try {
    await writeFile(temporary, merged?.text ?? text, { flag: 'wx', flush: true })
    // An empty hash, so a write that's cut short from here on is done again, even if the photo has gone back to its old details by then.
    if (isThere) db.prepare(`UPDATE metadata_files SET content_sha256 = x'' WHERE id = ? AND content_sha256 IS NOT NULL`).run(row.id)
    else record(db, row.id, Buffer.alloc(0), written)
    await rename(temporary, file)
  } catch (err) {
    // Another app may make this file before Pawlaroid does, and then it's theirs.
    if (!isThere) record(db, row.id, null, {})
    throw err
  } finally {
    await rm(temporary, { force: true })
  }
  await syncFolder(dirname(file))
  record(db, row.id, sha256, written)
  return true
}

function record(db: DatabaseSync, id: number, sha256: Buffer | null, { takenAt, location }: Written): void {
  db.prepare('UPDATE metadata_files SET content_sha256 = ?, written_taken_at = ?, written_latitude = ?, written_longitude = ? WHERE id = ?')
    .run(sha256, takenAt ?? null, location?.latitude ?? null, location?.longitude ?? null, id)
}

// Call this in a turn, for a photo's file that was removed. A file that Pawlaroid never moved into place, or that isn't metadata anymore, is someone else's, so it stays.
export async function deleteMetadataOf(db: DatabaseSync, photosDir: string, storedPath: string): Promise<void> {
  const rows = db.prepare(`
    SELECT ${rowColumns}, content_sha256 IS NOT NULL AS isWritten
    FROM asset_files JOIN metadata_files ON metadata_files.asset_id = asset_files.asset_id AND file_id = asset_files.id
    WHERE asset_files.path = ?
  `).all(storedPath) as unknown as (MetadataRow & { isWritten: number })[]
  for (const row of rows) {
    if (row.isWritten && await addedTo(photosDir, row, photoMetadata(db, row.assetId))) await rm(join(photosDir, row.path), { force: true })
    db.prepare('DELETE FROM metadata_files WHERE id = ?').run(row.id)
  }
}

function log(line: string): void {
  process.stderr.write(`${line}\n`)
}
