import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, test } from 'node:test'
import { DatabaseError } from '../server/db/database-error.ts'
import { loadMigrations, migrationsFolder } from '../server/db/load-migrations.ts'
import { migrate } from '../server/db/migrate.ts'
import { openDatabase } from '../server/db/open-database.ts'
import { addAsset, addAssetFile } from './helpers/add-asset.ts'
import { addDevice } from './helpers/add-device.ts'

const dir = mkdtempSync(join(tmpdir(), 'pawlaroid-migrations-'))
after(() => rmSync(dir, { recursive: true, force: true }))

let count = 0

function folderWith(files: Record<string, string>): string {
  const folder = join(dir, `folder-${count++}`)
  mkdirSync(folder)
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(folder, name), sql)
  return folder
}

function refusal(message: string): (err: unknown) => boolean {
  return (err) => err instanceof DatabaseError && err.message.includes(message)
}

test('the real migrations build the users table and set user_version to how many there are', () => {
  const db = openDatabase(':memory:', loadMigrations())
  const tables = db.prepare(`SELECT name FROM sqlite_schema WHERE type = 'table'`).all().map((row) => row.name)
  assert.ok(tables.includes('users'))
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  assert.equal(row.user_version, readdirSync(migrationsFolder).filter((name) => !name.startsWith('.')).length)
  db.close()
})

test('files load in number order, whatever order they were written in, with their contents as written', () => {
  const folder = folderWith({
    '0003-third.sql': 'CREATE TABLE c (id INTEGER PRIMARY KEY)\n',
    '0001-first.sql': 'CREATE TABLE a (id INTEGER PRIMARY KEY);\nINSERT INTO a (id) VALUES (1);\n',
    '0002-second-one.sql': 'CREATE TABLE b (id INTEGER PRIMARY KEY)',
  })
  assert.deepEqual(loadMigrations(folder), [
    'CREATE TABLE a (id INTEGER PRIMARY KEY);\nINSERT INTO a (id) VALUES (1);\n',
    'CREATE TABLE b (id INTEGER PRIMARY KEY)',
    'CREATE TABLE c (id INTEGER PRIMARY KEY)\n',
  ])
})

test('files starting with a dot are skipped', () => {
  const folder = folderWith({ '.DS_Store': 'junk', '0001-first.sql': 'SELECT 1' })
  assert.deepEqual(loadMigrations(folder), ['SELECT 1'])
})

test('an empty folder has no migrations', () => {
  assert.deepEqual(loadMigrations(folderWith({})), [])
})

test('a file that is not named like a migration is refused, naming it', () => {
  for (const name of ['notes.txt', '1-first.sql', '0001_first.sql', '0001-First.sql', '0001-first.SQL', '0001-first-.sql', '00001-first.sql']) {
    const folder = folderWith({ '0001-create-users.sql': 'SELECT 1', [name]: 'SELECT 2' })
    assert.throws(() => loadMigrations(folder), refusal(`${join(folder, name)} isn't named like a migration.`), name)
  }
})

test('two files with the same number are refused, naming both', () => {
  const folder = folderWith({ '0001-first.sql': 'SELECT 1', '0002-second.sql': 'SELECT 2', '0002-other.sql': 'SELECT 3' })
  assert.throws(
    () => loadMigrations(folder),
    refusal(`${join(folder, '0002-other.sql')} and ${join(folder, '0002-second.sql')} are both migration 2.`),
  )
})

test('a gap in the numbers is refused, naming the folder and the missing number', () => {
  const folder = folderWith({ '0001-first.sql': 'SELECT 1', '0003-third.sql': 'SELECT 3' })
  assert.throws(() => loadMigrations(folder), refusal(`There's no migration 2 in ${folder}.`))
})

test('files that start at 0002 are missing migration 1', () => {
  const folder = folderWith({ '0002-second.sql': 'SELECT 2' })
  assert.throws(() => loadMigrations(folder), refusal(`There's no migration 1 in ${folder}.`))
})

test('a session made before migration 3 keeps its row, with no device', () => {
  const migrations = loadMigrations()
  const db = openDatabase(':memory:', migrations.slice(0, 2))
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0)`)
  db.exec(`INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at) VALUES (1, 1, x'01', 0, 0)`)
  migrate(db, migrations)
  assert.deepEqual({ ...db.prepare('SELECT id, user_id, device_id FROM sessions').get() }, { id: 1, user_id: 1, device_id: null })
  db.close()
})

test('deleting a device deletes its sessions and no others', () => {
  const db = openDatabase(':memory:')
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0)`)
  db.exec(`INSERT INTO devices (id, user_id, install_id, name, model, created_at, last_seen_at) VALUES (1, 1, 'a', 'Alex''s iPhone', 'iPhone17,1', 0, 0), (2, 1, 'b', 'Alex''s iPad', 'iPad16,1', 0, 0)`)
  db.exec(`INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at, device_id) VALUES (1, 1, x'01', 0, 0, 1), (2, 1, x'02', 0, 0, NULL), (3, 1, x'03', 0, 0, 2)`)
  db.exec('DELETE FROM devices WHERE id = 1')
  assert.deepEqual(db.prepare('SELECT id FROM sessions').all().map((row) => row.id), [2, 3])
  db.close()
})

test('deleting a user deletes their devices and leaves other users alone', () => {
  const db = openDatabase(':memory:')
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0), (2, 'sam', 0)`)
  db.exec(`INSERT INTO devices (id, user_id, install_id, name, model, created_at, last_seen_at) VALUES (1, 1, 'a', 'Alex''s iPhone', 'iPhone17,1', 0, 0), (2, 2, 'a', 'Sam''s iPhone', 'iPhone17,1', 0, 0)`)
  db.exec(`INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at, device_id) VALUES (1, 1, x'01', 0, 0, 1), (2, 2, x'02', 0, 0, 2)`)
  db.exec('DELETE FROM users WHERE id = 2')
  assert.deepEqual(db.prepare('SELECT id FROM devices').all().map((row) => row.id), [1])
  assert.deepEqual(db.prepare('SELECT id FROM sessions').all().map((row) => row.id), [1])
  db.close()
})

function databaseWithSettings(): DatabaseSync {
  const db = openDatabase(':memory:')
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0), (2, 'sam', 0)`)
  db.exec(`INSERT INTO settings (user_id, key, value, updated_at) VALUES (1, 'edits', '"edit"', 0), (2, 'edits', '"original"', 0), (NULL, 'photo_path', '"{FILENAME}"', 0)`)
  return db
}

test('two accounts can save the same setting, but a second row for one account or for the server is refused', () => {
  const db = databaseWithSettings()
  assert.throws(() => db.exec(`INSERT INTO settings (user_id, key, value, updated_at) VALUES (1, 'edits', '"both"', 0)`), /UNIQUE constraint failed/)
  assert.throws(() => db.exec(`INSERT INTO settings (user_id, key, value, updated_at) VALUES (NULL, 'photo_path', '"{ASSET_ID}"', 0)`), /UNIQUE constraint failed/)
  db.close()
})

test('deleting an account deletes its settings and no others', () => {
  const db = databaseWithSettings()
  db.exec('DELETE FROM users WHERE id = 1')
  assert.deepEqual(db.prepare('SELECT user_id FROM settings ORDER BY user_id').all().map((row) => row.user_id), [null, 2])
  db.close()
})

function ownerIds(db: DatabaseSync): number[] {
  return db.prepare('SELECT id FROM users WHERE is_owner = 1').all().map((row) => row.id as number)
}

test('migration 4 makes the lowest-id admin the owner, even when a regular user has a lower id', () => {
  const migrations = loadMigrations()
  const db = openDatabase(':memory:', migrations.slice(0, 3))
  db.exec(`INSERT INTO users (id, username, is_admin, created_at) VALUES (1, 'alex', 0, 0), (2, 'sam', 1, 0), (3, 'robin', 1, 0)`)
  migrate(db, migrations)
  assert.deepEqual(ownerIds(db), [2])
  db.close()
})

test('migration 4 makes no one the owner when there are no admins', () => {
  const migrations = loadMigrations()
  const db = openDatabase(':memory:', migrations.slice(0, 3))
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0)`)
  migrate(db, migrations)
  assert.deepEqual(ownerIds(db), [])
  db.close()
})

test('a second owner is refused, and so is an owner who is not an admin', () => {
  const db = openDatabase(':memory:')
  db.exec(`INSERT INTO users (id, username, is_admin, is_owner, created_at) VALUES (1, 'alex', 1, 1, 0)`)
  assert.throws(() => db.exec(`INSERT INTO users (id, username, is_admin, is_owner, created_at) VALUES (2, 'sam', 1, 1, 0)`), /UNIQUE constraint failed/)
  assert.throws(() => db.exec(`INSERT INTO users (id, username, is_admin, is_owner, created_at) VALUES (3, 'robin', 0, 1, 0)`), /CHECK constraint failed/)
  assert.throws(() => db.exec('UPDATE users SET is_admin = 0 WHERE id = 1'), /CHECK constraint failed/)
  assert.deepEqual(ownerIds(db), [1])
  db.close()
})

function databaseWithDevices(): DatabaseSync {
  const db = openDatabase(':memory:')
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0), (2, 'sam', 0)`)
  addDevice(db, 1)
  addDevice(db, 1)
  return db
}

test('an account can not have one cloud ID twice, and two accounts can have the same one', () => {
  const db = databaseWithDevices()
  addAsset(db, 1, { cloudId: 'c1' })
  addAsset(db, 2, { cloudId: 'c1' })
  assert.throws(() => addAsset(db, 1, { cloudId: 'c1' }), /UNIQUE constraint failed/)
  db.close()
})

test('a device can not have one local ID twice while there is no cloud ID', () => {
  const db = databaseWithDevices()
  addAsset(db, 1, { deviceId: 1, localId: 'l1' })
  addAsset(db, 1, { deviceId: 2, localId: 'l1' })
  addAsset(db, 1, { deviceId: 1, localId: 'l1', cloudId: 'c1' })
  assert.throws(() => addAsset(db, 1, { deviceId: 1, localId: 'l1' }), /UNIQUE constraint failed/)
  db.close()
})

test('two paths that differ only in case are refused, for the asset and for its files', () => {
  const db = databaseWithDevices()
  const first = addAsset(db, 1, { pathBase: '1/2026/12/IMG_1234' })
  assert.throws(() => addAsset(db, 1, { pathBase: '1/2026/12/img_1234' }), /UNIQUE constraint failed/)
  addAssetFile(db, first, { path: '1/2026/12/IMG_1234.HEIC' })
  assert.throws(() => addAssetFile(db, first, { type: 'pairedVideo', path: '1/2026/12/img_1234.heic' }), /UNIQUE constraint failed/)
  db.close()
})

test('an asset can not have the same file type and hash twice, and a hash has to be 32 bytes', () => {
  const db = databaseWithDevices()
  const asset = addAsset(db, 1)
  addAssetFile(db, asset)
  addAssetFile(db, asset, { sha256: Buffer.alloc(32, 2) })
  addAssetFile(db, asset, { type: 'pairedVideo' })
  assert.throws(() => addAssetFile(db, asset), /UNIQUE constraint failed/)
  assert.throws(() => addAssetFile(db, asset, { sha256: Buffer.alloc(31) }), /CHECK constraint failed/)
  db.close()
})

test('deleting a user or a device that has photos fails and removes nothing', () => {
  const db = databaseWithDevices()
  addAsset(db, 1, { deviceId: 1 })
  assert.throws(() => db.exec('DELETE FROM devices WHERE id = 1'), /FOREIGN KEY constraint failed/)
  assert.throws(() => db.exec('DELETE FROM users WHERE id = 1'), /FOREIGN KEY constraint failed/)
  assert.equal(db.prepare('SELECT count(*) AS n FROM devices WHERE user_id = 1').get()?.n, 2)
  db.close()
})

test('deleting a user whose photos have no device fails, and an asset with files can not be deleted', () => {
  const db = databaseWithDevices()
  const asset = addAsset(db, 2)
  addAssetFile(db, asset)
  assert.throws(() => db.exec('DELETE FROM users WHERE id = 2'), /FOREIGN KEY constraint failed/)
  assert.throws(() => db.exec('DELETE FROM assets'), /FOREIGN KEY constraint failed/)
  db.close()
})
