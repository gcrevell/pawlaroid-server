import { isUtf8 } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { messageOf } from '../message-of.ts'
import { serverSetting } from '../settings/stored-settings.ts'
import { metadataFormats, type MetadataFormat } from './metadata-formats.ts'
import { photoMetadata, type PhotoMetadata } from './photo-metadata.ts'
import { incomingDir } from './photos-dir.ts'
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

interface MetadataRow {
  id: number
  assetId: number
  takenAt: string | null
  latitude: number | null
  longitude: number | null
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
  return true
}

// SQLite's result code 13 is SQLITE_FULL, and the high bits add detail.
function isDiskFull({ code, errcode = 0 }: { code?: string, errcode?: number }): boolean {
  return code === 'ENOSPC' || (errcode & 0xff) === 13
}

export function outdatedMetadata(db: DatabaseSync, assetId: number): OutdatedFile[] {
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
  const row = db.prepare(`
    SELECT id, asset_id AS assetId, written_taken_at AS takenAt, written_latitude AS latitude, written_longitude AS longitude
    FROM metadata_files WHERE path = ?
  `).get(path) as unknown as MetadataRow
  if (row.assetId !== assetId) {
    log(`Didn't write a metadata file for photo ${assetId}, because ${file} belongs to photo ${row.assetId}.`)
    return false
  }
  const isThere = lstatSync(file, { throwIfNoEntry: false }) !== undefined
  const merged = isThere ? await mergeInto(file, format, metadata, row) : { text, written: metadata }
  if (!merged) {
    log(`Left ${file} alone, because it isn't ${metadataFormats[format].file} that Pawlaroid can add to. Move or rename it, and Pawlaroid makes its own the next time it starts.`)
    return false
  }
  // So a write that's cut short is done again, even if the photo has gone back to its old details by then.
  db.prepare(`UPDATE metadata_files SET content_sha256 = x'' WHERE id = ? AND content_sha256 IS NOT NULL`).run(row.id)
  await replaceFile(photosDir, file, merged.text)
  const { takenAt = null, location } = merged.written
  db.prepare('UPDATE metadata_files SET content_sha256 = ?, written_taken_at = ?, written_latitude = ?, written_longitude = ? WHERE id = ?')
    .run(sha256, takenAt, location?.latitude ?? null, location?.longitude ?? null, row.id)
  return true
}

async function mergeInto(file: string, format: MetadataFormat, metadata: PhotoMetadata, { takenAt, latitude, longitude }: MetadataRow) {
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return undefined
  const bytes = await readFile(file)
  if (!isUtf8(bytes)) return undefined
  const location = latitude === null || longitude === null ? undefined : { latitude, longitude }
  return metadataFormats[format].merge(bytes.toString(), metadata, { takenAt: takenAt ?? undefined, location })
}

async function replaceFile(photosDir: string, file: string, text: string): Promise<void> {
  const temporary = join(incomingDir(photosDir), randomUUID())
  try {
    await writeFile(temporary, text, { flag: 'wx', flush: true })
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
  await syncFolder(dirname(file))
}

// Call this in a turn, for a photo's file that was removed. A file that Pawlaroid never finished writing, or that isn't metadata anymore, is someone else's, so it stays.
export async function deleteMetadataOf(db: DatabaseSync, photosDir: string, storedPath: string): Promise<void> {
  const rows = db.prepare(`
    SELECT metadata_files.id, metadata_files.asset_id AS assetId, metadata_files.path, content_sha256 IS NOT NULL AS isWritten,
      written_taken_at AS takenAt, written_latitude AS latitude, written_longitude AS longitude
    FROM asset_files JOIN metadata_files ON metadata_files.asset_id = asset_files.asset_id AND file_id = asset_files.id
    WHERE asset_files.path = ?
  `).all(storedPath) as unknown as (MetadataRow & { path: string, isWritten: number })[]
  for (const row of rows) {
    const file = join(photosDir, row.path)
    const format = extname(row.path).slice(1) as MetadataFormat
    if (row.isWritten && await mergeInto(file, format, photoMetadata(db, row.assetId), row)) await rm(file, { force: true })
    db.prepare('DELETE FROM metadata_files WHERE id = ?').run(row.id)
  }
}

function log(line: string): void {
  process.stderr.write(`${line}\n`)
}
