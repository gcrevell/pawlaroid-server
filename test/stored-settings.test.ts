import { strict as assert } from 'node:assert'
import type { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { openDatabase } from '../server/db/open-database.ts'
import { accountSetting, serverSetting } from '../server/settings/stored-settings.ts'

function databaseWithUsers(t: TestContext): DatabaseSync {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (1, 'alex', 0), (2, 'sam', 0)`)
  return db
}

function save(db: DatabaseSync, userId: number | null, key: string, value: unknown): void {
  db.prepare('INSERT INTO settings (user_id, key, value, updated_at) VALUES (?, ?, ?, 0)').run(userId, key, JSON.stringify(value))
}

test('a setting nobody has saved has its default', (t) => {
  const db = databaseWithUsers(t)
  assert.equal(serverSetting(db, 'photoPath'), '{USER_ID}/{YYYY}/{MM}/{FILENAME}')
  assert.equal(serverSetting(db, 'maxFileSizeBytes'), 53_687_091_200)
  assert.equal(accountSetting(db, 1, 'edits'), 'both')
})

test('a saved server setting is read from its snake_case key', (t) => {
  const db = databaseWithUsers(t)
  save(db, null, 'photo_path', '{USER_NAME}/{FILENAME}')
  save(db, null, 'max_file_size_bytes', 2 * 1024 ** 3)
  assert.equal(serverSetting(db, 'photoPath'), '{USER_NAME}/{FILENAME}')
  assert.equal(serverSetting(db, 'maxFileSizeBytes'), 2 * 1024 ** 3)
})

test('a saved account setting applies to that account and no other', (t) => {
  const db = databaseWithUsers(t)
  save(db, 1, 'edits', 'original')
  assert.equal(accountSetting(db, 1, 'edits'), 'original')
  assert.equal(accountSetting(db, 2, 'edits'), 'both')
})

test('a change applies from the next read', (t) => {
  const db = databaseWithUsers(t)
  save(db, 1, 'edits', 'original')
  assert.equal(accountSetting(db, 1, 'edits'), 'original')
  db.exec(`UPDATE settings SET value = '"edit"'`)
  assert.equal(accountSetting(db, 1, 'edits'), 'edit')
})

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false

test('each setting has its own type, and is only read in its own scope', (t) => {
  const db = databaseWithUsers(t)
  // Only npm run typecheck checks these. A line fails to compile when its type is wrong.
  true satisfies Same<ReturnType<typeof accountSetting<'edits'>>, 'both' | 'edit' | 'original'>
  true satisfies Same<ReturnType<typeof serverSetting<'photoPath'>>, string>
  true satisfies Same<ReturnType<typeof serverSetting<'maxFileSizeBytes'>>, number>
  // @ts-expect-error edits belongs to an account
  serverSetting(db, 'edits')
  // @ts-expect-error photoPath belongs to the server
  accountSetting(db, 1, 'photoPath')
})
