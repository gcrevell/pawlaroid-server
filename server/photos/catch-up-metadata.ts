import type { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import { messageOf } from '../message-of.ts'
import { inTurn } from './store-file.ts'
import { outdatedMetadata, writeMetadata } from './write-metadata.ts'

interface Pass {
  startsOver: boolean
  done: Promise<void>
}

const passes = new WeakMap<DatabaseSync, Pass>()

// Writes the metadata files that are missing or out of date. During a pass, it makes that one start over, so a new setting reaches every photo.
export function catchUpMetadata(db: DatabaseSync, photosDir: string): Promise<void> {
  const running = passes.get(db)
  if (running) {
    running.startsOver = true
    return running.done
  }
  const pass: Pass = { startsOver: false, done: Promise.resolve() }
  passes.set(db, pass)
  pass.done = run(db, photosDir, pass)
  return pass.done
}

async function run(db: DatabaseSync, photosDir: string, pass: Pass): Promise<void> {
  try {
    const nextPhoto = db.prepare(`
      SELECT id FROM assets WHERE id > ? AND EXISTS (
        SELECT 1 FROM asset_files WHERE asset_id = assets.id AND stored_at IS NOT NULL AND removed_at IS NULL
      ) ORDER BY id LIMIT 1
    `)
    let id = 0
    while (true) {
      // Checking a photo blocks, so let requests in before the next one.
      await setImmediate()
      if (pass.startsOver) id = 0
      pass.startsOver = false
      const next = nextPhoto.get(id) as { id: number } | undefined
      if (!next) return
      id = next.id
      const hasRoom = !outdatedMetadata(db, id) || await inTurn(() => writeMetadata(db, photosDir, next.id))
      if (!hasRoom && !pass.startsOver) {
        return log('Stopped writing metadata files, because the disk is full. Free up some space for the photos and config folders, then restart Pawlaroid.')
      }
    }
  } catch (err) {
    log(`Stopped writing metadata files. ${messageOf(err)} Pawlaroid tries again the next time it starts.`)
  } finally {
    passes.delete(db)
  }
}

function log(line: string): void {
  process.stderr.write(`${line}\n`)
}
