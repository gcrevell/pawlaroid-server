import { lstatSync, unlinkSync, type Stats } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { messageOf } from '../message-of.ts'

interface LeftoverRow {
  path: string
  size: number
}

// Call this before the server listens, with the config folder locked, so no upload is placing a file.
export function cleanUpUploads(db: DatabaseSync, photosDir: string): void {
  // A path is reserved for as long as its row exists, so anyone's file could be there later. Only a regular file of the row's size is Pawlaroid's.
  const rows = db.prepare(`
    SELECT path, size FROM asset_files WHERE path IS NOT NULL AND (stored_at IS NULL OR removed_at IS NOT NULL)
  `).all() as unknown as LeftoverRow[]
  for (const { path, size } of rows) {
    const file = join(photosDir, path)
    const found = check(file)
    if (!found?.isFile() || found.size !== size) continue
    try {
      unlinkSync(file)
    } catch (err) {
      log(`Couldn't delete ${file}, which an upload or delete that was cut off left behind. ${messageOf(err)} Delete it yourself. Pawlaroid tries again each time it starts.`)
    }
  }
}

function check(file: string): Stats | undefined {
  try {
    return lstatSync(file, { throwIfNoEntry: false })
  } catch (err) {
    // A file where a folder should be means nothing is at this path.
    if ((err as NodeJS.ErrnoException).code !== 'ENOTDIR') {
      log(`Couldn't check ${file}, a path Pawlaroid keeps for a photo, so it left it alone. ${messageOf(err)} Pawlaroid needs access to the folders on that path.`)
    }
  }
}

function log(line: string): void {
  process.stderr.write(`${line}\n`)
}
