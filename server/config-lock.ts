import { accessSync, constants, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { writableFolderAdvice } from './config-dir.ts'
import { messageOf } from './message-of.ts'

export class ConfigLockError extends Error {}

// SQLite's result code 5 is SQLITE_BUSY, and the high bits add detail.
const busyCode = 5

// The lock is released when the connection is closed or garbage collected, or when the process ends, even by SIGKILL. This array keeps the connection referenced, and nothing closes it, so a shutdown that is still finishing a file keeps the lock.
const held: DatabaseSync[] = []

export function lockConfigDir(dir: string): void {
  const file = join(dir, 'pawlaroid.lock')
  try {
    mkdirSync(dir, { recursive: true })
  } catch (err) {
    throw folderError(dir, err)
  }
  let lock: DatabaseSync | undefined
  try {
    // Waiting a moment lets two Pawlaroids that start together decide who goes first, and a restart wait for the old one to stop.
    lock = new DatabaseSync(file, { timeout: 1000 })
    lock.exec('BEGIN EXCLUSIVE')
    // SQLite opens a file it can't write read-only, and then locks nothing. Writing fails on that file.
    lock.exec('PRAGMA user_version = 1')
    held.push(lock)
  } catch (err) {
    if (lock?.isOpen) lock.close()
    if ((((err as { errcode?: number }).errcode ?? 0) & 0xff) === busyCode) {
      throw new ConfigLockError(`Another Pawlaroid is using ${dir}. Stop it, or give this one its own folders with PAWLAROID_CONFIG_DIR and PAWLAROID_PHOTOS_DIR.`)
    }
    if (!canWrite(dir)) throw folderError(dir, err)
    throw new ConfigLockError(`Couldn't lock ${file}. ${messageOf(err)} If the disk is full, free some space. Otherwise, move pawlaroid.lock away, and Pawlaroid will make a new one.`)
  }
}

function folderError(dir: string, err: unknown): ConfigLockError {
  return new ConfigLockError(`Couldn't open the config folder ${dir}. ${messageOf(err)} ${writableFolderAdvice(dir, 'PAWLAROID_CONFIG_DIR')}`)
}

function canWrite(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK | constants.X_OK)
    return true
  } catch {
    return false
  }
}
