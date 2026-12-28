import { isUtf8 } from 'node:buffer'
import { lstatSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'
import type { Written } from './merge-xmp.ts'
import { metadataFormats, type MetadataFormat } from './metadata-formats.ts'
import { photoMetadata, type PhotoMetadata } from './photo-metadata.ts'

export interface MetadataRow {
  id: number
  assetId: number
  path: string
  takenAt: string | null
  latitude: number | null
  longitude: number | null
}

export const rowColumns = `
  metadata_files.id, metadata_files.asset_id AS assetId, metadata_files.path,
  written_taken_at AS takenAt, written_latitude AS latitude, written_longitude AS longitude
`

// When a photo's files each had their own, its shared file starts from the first of these.
const seedOrder: AssetFields['files'][number]['type'][] = [
  'photo', 'video', 'alternatePhoto', 'fullSizePhoto', 'fullSizeVideo', 'pairedVideo', 'fullSizePairedVideo',
]

// The files Pawlaroid wrote for a photo under the settings from before, in the order to start a new one from.
export function oldMetadata(db: DatabaseSync, assetId: number, current: string[]): MetadataRow[] {
  if (current.length === 0) return []
  return db.prepare(`
    SELECT ${rowColumns} FROM metadata_files LEFT JOIN asset_files ON asset_files.id = file_id
    WHERE metadata_files.asset_id = ? AND content_sha256 IS NOT NULL AND removed_at IS NULL
      AND metadata_files.path NOT IN (SELECT value FROM json_each(?))
    ORDER BY (SELECT key FROM json_each(?) WHERE value = asset_files.type), file_id DESC
  `).all(assetId, JSON.stringify(current), JSON.stringify(seedOrder)) as unknown as MetadataRow[]
}

// Call this in a turn, once every current file is written. An old file stays if another app added something that a current one doesn't have.
export async function replaceMetadata(db: DatabaseSync, photosDir: string, assetId: number, current: string[]): Promise<void> {
  const old = oldMetadata(db, assetId, current)
  if (old.length === 0) return
  const metadata = photoMetadata(db, assetId)
  const rowOf = db.prepare(`SELECT ${rowColumns} FROM metadata_files WHERE path = ?`)
  const kept = await Promise.all(current.map((path) => addedTo(photosDir, rowOf.get(path) as unknown as MetadataRow, metadata)))
  for (const row of old) {
    const file = join(photosDir, row.path)
    const added = lstatSync(file, { throwIfNoEntry: false }) ? await addedTo(photosDir, row, metadata) : []
    if (added?.every((addition) => kept.every((additions) => additions?.includes(addition)))) {
      await rm(file, { force: true })
      db.prepare('DELETE FROM metadata_files WHERE id = ?').run(row.id)
    } else {
      db.prepare('UPDATE metadata_files SET content_sha256 = NULL WHERE id = ?').run(row.id)
      process.stderr.write(`Kept ${file}, because another app added or changed details in it that aren't in the photo's new metadata. Pawlaroid no longer updates it, so delete it once you don't need them.\n`)
    }
  }
}

// Returns undefined for a file that isn't metadata anymore.
export async function addedTo(photosDir: string, row: MetadataRow, metadata: PhotoMetadata): Promise<string[] | undefined> {
  const text = await readText(join(photosDir, row.path))
  return text === undefined ? undefined : metadataFormats[formatOf(row.path)].added(text, metadata, writtenIn(row))
}

export function formatOf(path: string): MetadataFormat {
  return extname(path).slice(1) as MetadataFormat
}

export function writtenIn({ takenAt, latitude, longitude }: MetadataRow): Written {
  return { takenAt: takenAt ?? undefined, location: latitude === null || longitude === null ? undefined : { latitude, longitude } }
}

// Returns undefined for anything that isn't a text file.
export async function readText(file: string): Promise<string | undefined> {
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return undefined
  const bytes = await readFile(file)
  return isUtf8(bytes) ? bytes.toString() : undefined
}
