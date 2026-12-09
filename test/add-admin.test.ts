import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, test } from 'node:test'
import { verifyPassword } from '../server/accounts/passwords.ts'

const root = mkdtempSync(join(tmpdir(), 'pawlaroid-add-admin-'))
const dir = join(root, 'config')
after(() => rmSync(root, { recursive: true, force: true }))

function addAdmin(): string {
  return execFileSync(process.execPath, ['scripts/add-admin.ts'], { env: { ...process.env, PAWLAROID_CONFIG_DIR: dir }, encoding: 'utf8' })
}

function users(): { username: string, password_hash: string, is_admin: number }[] {
  const db = new DatabaseSync(join(dir, 'pawlaroid.db'))
  try {
    return db.prepare('SELECT username, password_hash, is_admin FROM users').all() as ReturnType<typeof users>
  } finally {
    db.close()
  }
}

test('add-admin makes the config folder, adds an admin named admin, and leaves it alone when run again', async () => {
  assert.match(addAdmin(), /Added the admin account .* Sign in as admin with the password Password\$1\./)
  const [user] = users()
  assert.equal(user.username, 'admin')
  assert.equal(user.is_admin, 1)
  assert.ok(await verifyPassword('Password$1', user.password_hash))

  assert.match(addAdmin(), /already has an account named admin, so it was left as it is\./)
  assert.equal(users().length, 1)
})
