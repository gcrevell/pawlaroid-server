import { lstatSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { writableFolderAdvice } from '../config-dir.ts'
import { messageOf } from '../message-of.ts'
import { PhotosDirError } from './photos-dir-error.ts'

export function photosDir(env: NodeJS.ProcessEnv = process.env): string {
  return resolve(env.PAWLAROID_PHOTOS_DIR || 'photos')
}

export const incomingName = '.incoming'

export function isInIncoming(path: string): boolean {
  const [folder, ...rest] = path.split('/')
  return rest.length > 0 && folder.replace(/[. ]+$/, '').toLowerCase() === incomingName
}

export function incomingDir(dir: string): string {
  return join(dir, incomingName)
}

export function openPhotosDir(dir: string): void {
  const incoming = incomingDir(dir)
  try {
    mkdirSync(dir, { recursive: true })
    const found = lstatSync(incoming, { throwIfNoEntry: false })
    if (found && !found.isDirectory()) {
      throw new PhotosDirError(`${incoming} isn't a folder. Pawlaroid keeps unfinished uploads in a folder there, so move or rename what's there now.`)
    }
    // Making the folder again, rather than only emptying it, also proves that Pawlaroid can write to dir.
    rmSync(incoming, { recursive: true, force: true })
    mkdirSync(incoming)
  } catch (err) {
    if (err instanceof PhotosDirError) throw err
    throw new PhotosDirError(`Couldn't open the photos folder ${dir}. ${messageOf(err)} ${writableFolderAdvice(dir, 'PAWLAROID_PHOTOS_DIR')}`)
  }
}
