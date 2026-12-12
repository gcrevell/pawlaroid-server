import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { hashPassword } from '../server/accounts/passwords.ts'
import { databaseFile, openDatabase } from '../server/db/open-database.ts'

const username = 'admin'
const password = 'Password$1'

const file = databaseFile()
mkdirSync(dirname(file), { recursive: true })
const db = openDatabase(file)
const added = db.prepare(`
  INSERT INTO users (username, password_hash, is_admin, is_owner, created_at)
  SELECT ?, ?, 1, NOT EXISTS (SELECT 1 FROM users), ? WHERE true
  ON CONFLICT (username) DO NOTHING
`).run(username, await hashPassword(password), Date.now()).changes === 1
db.close()

process.stdout.write(added
  ? `Added the admin account to ${file}. Sign in as ${username} with the password ${password}.\n`
  : `${file} already has an account named ${username}, so it was left as it is.\n`)
