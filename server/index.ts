import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { hasAccounts } from './accounts/has-accounts.ts'
import { newSetupCode } from './accounts/setup-code.ts'
import { v1Routes } from './api/v1/routes.ts'
import { createApp } from './app.ts'
import { configDir } from './config-dir.ts'
import { ConfigLockError, lockConfigDir } from './config-lock.ts'
import { DatabaseError } from './db/database-error.ts'
import { databaseFile, openDatabase } from './db/open-database.ts'
import { cleanUpUploads } from './photos/clean-up-uploads.ts'
import { openPhotosDir, photosDir } from './photos/photos-dir.ts'
import { PhotosDirError } from './photos/photos-dir-error.ts'
import { deleteExpiredSessions } from './sessions/sessions.ts'
import { loadSettings, settingsFile } from './settings/load-settings.ts'
import { SettingsError } from './settings/settings-error.ts'
import { setTimeouts } from './timeouts.ts'
import { webDir } from './web-files.ts'

function fail(message: string): never {
  process.stderr.write(`Pawlaroid didn't start. ${message}\n`)
  process.exit(1)
}

function lock(dir: string): void {
  try {
    lockConfigDir(dir)
  } catch (err) {
    if (err instanceof ConfigLockError) fail(err.message)
    throw err
  }
}

function load(file: string): ReturnType<typeof loadSettings> {
  try {
    return loadSettings(file)
  } catch (err) {
    if (err instanceof SettingsError) fail(err.message)
    throw err
  }
}

function open(file: string): ReturnType<typeof openDatabase> {
  try {
    return openDatabase(file)
  } catch (err) {
    if (err instanceof DatabaseError) fail(err.message)
    throw err
  }
}

function openPhotos(dir: string): void {
  try {
    openPhotosDir(dir)
  } catch (err) {
    if (err instanceof PhotosDirError) fail(err.message)
    throw err
  }
}

if (!existsSync(webDir)) fail("Pawlaroid's web UI isn't built. Run npm run build, then start it again.")

// Nothing else touches the folders until this is held. It lasts until the process ends.
lock(configDir())

const file = settingsFile()
const { settings, created } = load(file)
if (created) process.stdout.write(`Wrote the default settings to ${file}.\n`)

const photos = photosDir()
openPhotos(photos)

const dbFile = databaseFile()
const db = open(dbFile)
deleteExpiredSessions(db, Date.now())
let setupCode: string | undefined
if (!hasAccounts(db)) {
  setupCode = newSetupCode()
  process.stdout.write(`Pawlaroid has no accounts yet. Create the first one with the setup code ${setupCode}. A new code is made each time Pawlaroid starts.\n`)
}

const { port } = settings
const server = createServer(createApp({ routes: v1Routes, db, photosDir: photos, webDir, setupCode, settings }))
setTimeouts(server)
server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') fail(`Port ${port} is already in use. Stop whatever is using it, or change "port" in ${file}.`)
  fail(err.stack ?? err.message)
})
server.listen(port, () => {
  // Only the process that holds the port may delete files. Nothing is answered until this synchronous call is done.
  cleanUpUploads(db, photos)
  process.stdout.write(`Pawlaroid is listening on port ${port}, with its settings in ${file} and its data in ${dbFile}.\n`)
})

process.on('SIGTERM', () => {
  server.close()
  server.closeAllConnections()
  db.close()
  process.exit(0)
})
