import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { writableFolderAdvice } from './config-dir.ts'
import { messageOf } from './message-of.ts'

export class ConfigLockError extends Error {}

// SQLite's result codes: 5 is SQLITE_BUSY, 8 is SQLITE_READONLY and 14 is SQLITE_CANTOPEN, and the high bits add detail.
const busyCode = 5
const cantWriteCodes = [8, 14]
const cantWriteErrors = ['EACCES', 'EPERM', 'EROFS']

// The lock is held until the returned connection is closed or the process ends, even by SIGKILL. Keep the connection in use: SQLite releases the lock when it's garbage collected.
export function lockConfigDir(dir: string): DatabaseSync {
  let lock: DatabaseSync | undefined
  try {
    mkdirSync(dir, { recursive: true })
    lock = new DatabaseSync(join(dir, 'pawlaroid.lock'))
    lock.exec('BEGIN EXCLUSIVE')
    return lock
  } catch (err) {
    if (lock?.isOpen) lock.close()
    const { code, errcode } = err as { code?: string, errcode?: number }
    if (errcode !== undefined && (errcode & 0xff) === busyCode) {
      throw new ConfigLockError(`Another Pawlaroid is using ${dir}. Stop it, or give this one its own folders with PAWLAROID_CONFIG_DIR and PAWLAROID_PHOTOS_DIR.`)
    }
    if ((errcode !== undefined && cantWriteCodes.includes(errcode & 0xff)) || (code !== undefined && cantWriteErrors.includes(code))) {
      throw new ConfigLockError(`Couldn't lock ${dir}. ${messageOf(err)} ${writableFolderAdvice(dir, 'PAWLAROID_CONFIG_DIR')}`)
    }
    throw err
  }
}
