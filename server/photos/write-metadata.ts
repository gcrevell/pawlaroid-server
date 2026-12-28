import { isUtf8 } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { messageOf } from '../message-of.ts'
import { serverSetting } from '../settings/stored-settings.ts'
import { mergeXmp } from './merge-xmp.ts'
import { photoMetadata, type PhotoMetadata } from './photo-metadata.ts'
import { incomingDir } from './photos-dir.ts'
import { syncFolder } from './sync-folder.ts'
import { photoXmp } from './xmp.ts'

interface OutdatedFile {
  path: string
  metadata: PhotoMetadata
  text: string
  sha256: Buffer
}

interface MetadataRow {
  id: number
  takenAt: string | null
  latitude: number | null
  longitude: number | null
}

// Call this in a turn. A failure is only logged, because the photo itself is stored. Returns false when the disk is full.
export async function writeMetadata(db: DatabaseSync, photosDir: string, assetId: number): Promise<boolean> {
  try {
    let isWritten = true
    // The photo can be described again during a write.
    for (let file = outdatedMetadata(db, assetId); file && isWritten; file = outdatedMetadata(db, assetId)) {
      isWritten = await update(db, photosDir, assetId, file)
    }
    return true
  } catch (err) {
    log(`Couldn't write the metadata file of photo ${assetId}. ${messageOf(err)} The photo itself is stored.`)
    return !isDiskFull(err as NodeJS.ErrnoException)
  }
}

// SQLite's result code 13 is SQLITE_FULL, and the high bits add detail.
function isDiskFull({ code, errcode = 0 }: { code?: string, errcode?: number }): boolean {
  return code === 'ENOSPC' || (errcode & 0xff) === 13
}

export function outdatedMetadata(db: DatabaseSync, assetId: number): OutdatedFile | undefined {
  if (serverSetting(db, 'metadataFormat') === 'off') return undefined
  const metadata = photoMetadata(db, assetId)
  if (metadata.files.length === 0) return undefined
  const { path } = db.prepare(`SELECT path_base || '.xmp' AS path FROM assets WHERE id = ?`).get(assetId) as { path: string }
  const text = photoXmp(metadata)
  const sha256 = createHash('sha256').update(text).digest()
  const isUpToDate = db.prepare('SELECT 1 FROM metadata_files WHERE path = ? AND content_sha256 = ?').get(path, sha256) !== undefined
  return isUpToDate ? undefined : { path, metadata, text, sha256 }
}

async function update(db: DatabaseSync, photosDir: string, assetId: number, { path, metadata, text, sha256 }: OutdatedFile): Promise<boolean> {
  db.prepare('INSERT INTO metadata_files (asset_id, path) VALUES (?, ?) ON CONFLICT (path) DO NOTHING').run(assetId, path)
  const row = db.prepare(`
    SELECT id, written_taken_at AS takenAt, written_latitude AS latitude, written_longitude AS longitude FROM metadata_files WHERE path = ?
  `).get(path) as unknown as MetadataRow
  const file = join(photosDir, path)
  const isThere = lstatSync(file, { throwIfNoEntry: false }) !== undefined
  const merged = isThere ? await mergeInto(file, metadata, row) : { text, written: metadata }
  if (!merged) {
    log(`Left ${file} alone, because it isn't an XMP file that Pawlaroid can add to. Move or rename it, and Pawlaroid makes its own the next time it starts.`)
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

async function mergeInto(file: string, metadata: PhotoMetadata, { takenAt, latitude, longitude }: MetadataRow) {
  if (!lstatSync(file).isFile()) return undefined
  const bytes = await readFile(file)
  if (!isUtf8(bytes)) return undefined
  const location = latitude === null || longitude === null ? undefined : { latitude, longitude }
  return mergeXmp(bytes.toString(), metadata, { takenAt: takenAt ?? undefined, location })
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

function log(line: string): void {
  process.stderr.write(`${line}\n`)
}
