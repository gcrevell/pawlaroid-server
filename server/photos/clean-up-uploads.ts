import { lstatSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { messageOf } from '../message-of.ts'

interface LeftoverRow {
  path: string
  size: number
}

// Call this before the server answers a request, so no upload is placing a file.
export function cleanUpUploads(db: DatabaseSync, photosDir: string): void {
  // A path is reserved for as long as its row exists, so anyone's file could be there later. Only a regular file of the row's size is Pawlaroid's.
  const rows = db.prepare(`
    SELECT path, size FROM asset_files WHERE path IS NOT NULL AND (stored_at IS NULL OR removed_at IS NOT NULL)
  `).all() as unknown as LeftoverRow[]
  for (const { path, size } of rows) {
    const file = join(photosDir, path)
    try {
      const found = lstatSync(file, { throwIfNoEntry: false })
      if (found?.isFile() && found.size === size) unlinkSync(file)
    } catch (err) {
      // A file where a folder should be means nothing is at this path.
      if ((err as NodeJS.ErrnoException).code === 'ENOTDIR') continue
      process.stderr.write(`Couldn't remove ${file}, which an upload or delete that was cut off may have left. ${messageOf(err)} Delete it yourself, or let Pawlaroid write to ${dirname(file)}. Pawlaroid tries again each time it starts.\n`)
    }
  }
}
