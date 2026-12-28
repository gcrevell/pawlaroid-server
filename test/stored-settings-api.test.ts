import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import type { SectionResponse, SettingsResponse } from '../server/api/v1/settings-response.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'


async function withApp(run: (app: StartedApp, cookie: string) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes })
  try {
    await createAccount(app)
    await run(app, `pawlaroid_session=${sessionToken(await signIn(app))}`)
  } finally {
    await app.close()
  }
}

async function sectionsOf(app: StartedApp, cookie: string): Promise<SectionResponse[]> {
  const res = await fetch(`${app.base}/api/v1/settings`, { headers: { Cookie: cookie } })
  assert.equal(res.status, 200)
  const { settings } = await res.json() as SettingsResponse
  assert.deepEqual(settings.map(({ id, name, icon }) => ({ id, name, icon })), [{ id: 'backup', name: 'Backup settings', icon: 'upload' }])
  return settings[0].sections
}

function valuesOf(sections: SectionResponse[]): Record<string, unknown> {
  return Object.fromEntries(sections.flatMap((section) => section.settings).map(({ key, value }) => [key, value]))
}

async function signInAsSam(app: StartedApp): Promise<string> {
  app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) SELECT 'sam', password_hash, 0, 0 FROM users WHERE username = 'alex'`).run()
  return `pawlaroid_session=${sessionToken(await signIn(app, { username: 'sam' }))}`
}

test('a new account gets every default, in the files, uploads and sync sections', () => withApp(async (app, cookie) => {
  const sections = await sectionsOf(app, cookie)
  assert.deepEqual(sections.map(({ id }) => id), ['files', 'uploads', 'sync'])
  assert.deepEqual(valuesOf(sections), {
    photoPath: '{USER_ID}/{YYYY}/{MM}/{FILENAME}',
    maxFileSizeBytes: 53_687_091_200,
    livePhotoVideos: true,
    rawWithJpeg: true,
    allBurstFrames: true,
    hiddenPhotos: true,
    videos: true,
    screenRecordings: true,
    screenshots: true,
    edits: 'both',
    keepOlderEdits: true,
    fullSyncDays: 7,
  })
}))

test('a setting has what a client needs to show it, and nothing it lacks', () => withApp(async (app, cookie) => {
  const [files, uploads, sync] = await sectionsOf(app, cookie)
  assert.equal(files.adminOnly, true)
  assert.equal('adminOnly' in sync, false)
  assert.deepEqual(sync.settings[0], {
    key: 'fullSyncDays',
    name: 'Full sync interval',
    type: 'number',
    value: 7,
    min: 1,
    max: 90,
    unit: 'days',
    description: 'How often each device checks its whole library against the server.',
    info: "Backups normally check only new and changed photos. A full sync compares the whole library with the server and uploads anything that's missing.",
  })
  assert.deepEqual(files.settings[1], {
    key: 'maxFileSizeBytes',
    name: 'Largest file',
    type: 'number',
    value: 53_687_091_200,
    min: 1024 ** 3,
    step: 10 * 1024 ** 3,
    unit: 'bytes',
    description: 'The server refuses anything bigger.',
  })
  const screenRecordings = uploads.settings.find(({ key }) => key === 'screenRecordings')
  assert.deepEqual(screenRecordings, {
    key: 'screenRecordings',
    name: 'Screen recordings',
    type: 'boolean',
    value: true,
    disabledWhen: { key: 'videos', is: false, message: 'Skipped while Videos is off.' },
  })
  const edits = uploads.settings.find(({ key }) => key === 'edits')
  assert.ok(edits && 'options' in edits)
  assert.deepEqual(edits.options.map(({ value, warning }) => [value, warning !== undefined]), [['both', false], ['edit', true], ['original', false]])
  assert.equal(JSON.stringify(uploads).includes('"scope"'), false)
  assert.equal(JSON.stringify(uploads).includes('"default"'), false)
}))

test('a saved value shows for its own account and not for another', () => withApp(async (app, cookie) => {
  const sam = await signInAsSam(app)
  const alex = app.db.prepare(`SELECT id FROM users WHERE username = 'alex'`).get() as { id: number }
  app.db.prepare(`INSERT INTO settings (user_id, key, value, updated_at) VALUES (?, 'full_sync_days', '14', 0)`).run(alex.id)
  assert.equal(valuesOf(await sectionsOf(app, cookie)).fullSyncDays, 14)
  assert.equal(valuesOf(await sectionsOf(app, sam)).fullSyncDays, 7)
}))

test('someone who is not an admin gets the files section too', () => withApp(async (app) => {
  const sections = await sectionsOf(app, await signInAsSam(app))
  assert.deepEqual(sections.map(({ id }) => id), ['files', 'uploads', 'sync'])
}))

test('a request with no session gets 401', () => withApp(async (app) => {
  const res = await fetch(`${app.base}/api/v1/settings`)
  assert.equal(res.status, 401)
}))

test('a saved server setting shows for every account, whatever another account saved under its key', () => withApp(async (app, cookie) => {
  const sam = await signInAsSam(app)
  const alex = app.db.prepare(`SELECT id FROM users WHERE username = 'alex'`).get() as { id: number }
  app.db.prepare(`INSERT INTO settings (user_id, key, value, updated_at) VALUES (NULL, 'max_file_size_bytes', '2147483648', 0), (?, 'max_file_size_bytes', '3221225472', 0)`).run(alex.id)
  assert.equal(valuesOf(await sectionsOf(app, cookie)).maxFileSizeBytes, 2 * 1024 ** 3)
  assert.equal(valuesOf(await sectionsOf(app, sam)).maxFileSizeBytes, 2 * 1024 ** 3)
}))
