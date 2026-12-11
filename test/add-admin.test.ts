import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, test } from 'node:test'
import { verifyPassword } from '../server/accounts/passwords.ts'
import { openDatabase } from '../server/db/open-database.ts'

const root = mkdtempSync(join(tmpdir(), 'pawlaroid-add-admin-'))
const dir = join(root, 'config')
after(() => rmSync(root, { recursive: true, force: true }))

function addAdmin(configDir: string = dir): string {
  return execFileSync(process.execPath, ['scripts/add-admin.ts'], { env: { ...process.env, PAWLAROID_CONFIG_DIR: configDir }, encoding: 'utf8' })
}

function users(): { username: string, password_hash: string, is_admin: number, is_owner: number }[] {
  const db = new DatabaseSync(join(dir, 'pawlaroid.db'))
  try {
    return db.prepare('SELECT username, password_hash, is_admin, is_owner FROM users').all() as ReturnType<typeof users>
  } finally {
    db.close()
  }
}

test('add-admin makes the config folder, adds an admin named admin, and leaves it alone when run again', async () => {
  assert.match(addAdmin(), /Added the admin account .* Sign in as admin with the password Password\$1\./)
  const [user] = users()
  assert.equal(user.username, 'admin')
  assert.equal(user.is_admin, 1)
  assert.equal(user.is_owner, 1)
  assert.ok(await verifyPassword('Password$1', user.password_hash))

  assert.match(addAdmin(), /already has an account named admin, so it was left as it is\./)
  assert.equal(users().length, 1)
})

test('add-admin makes the admin the owner only when the database has no accounts', () => {
  const folder = mkdtempSync(join(root, 'has-account-'))
  const file = join(folder, 'pawlaroid.db')
  const db = openDatabase(file)
  db.exec(`INSERT INTO users (username, created_at) VALUES ('alex', 0)`)
  addAdmin(folder)
  const rows = db.prepare('SELECT username, is_owner FROM users ORDER BY id').all()
  db.close()
  assert.deepEqual(rows.map((row) => ({ ...row })), [{ username: 'alex', is_owner: 0 }, { username: 'admin', is_owner: 0 }])
})
