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
    metadataFormat: 'xmp',
    metadataScope: 'photo',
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

function put(app: StartedApp, cookie: string | undefined, body: unknown): Promise<Response> {
  return fetch(`${app.base}/api/v1/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(cookie === undefined ? {} : { Cookie: cookie }) },
    body: JSON.stringify(body),
  })
}

function storedRows(app: StartedApp): unknown[] {
  return app.db.prepare('SELECT user_id, key, value FROM settings ORDER BY key, user_id').all().map((row) => ({ ...row }))
}

test('saving a setting changes only that one, and answers with every setting', () => withApp(async (app, cookie) => {
  const res = await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 14 }, { key: 'edits', value: 'original' }] })
  assert.equal(res.status, 200)
  const answered: Record<string, unknown> = valuesOf(((await res.json()) as SettingsResponse).settings[0].sections)
  assert.equal(answered.videos, true)
  assert.deepEqual(answered, { ...valuesOf(await sectionsOf(app, cookie)), fullSyncDays: 14, edits: 'original' })
  const alex = app.db.prepare(`SELECT id FROM users WHERE username = 'alex'`).get() as { id: number }
  assert.deepEqual(storedRows(app), [
    { user_id: alex.id, key: 'edits', value: '"original"' },
    { user_id: alex.id, key: 'full_sync_days', value: '14' },
  ])
}))

test('one bad value among good ones saves nothing', () => withApp(async (app, cookie) => {
  const res = await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 14 }, { key: 'edits', value: 'sometimes' }] })
  assert.equal(res.status, 400)
  assert.deepEqual(await res.json(), {
    error: 'Nothing was saved. Check Edits. The value must be one of both, edit, original.',
    code: 'invalid_setting',
  })
  assert.deepEqual(storedRows(app), [])
}))

test('a value checkSetting refuses is named by its shown name', () => withApp(async (app, cookie) => {
  const res = await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 91 }] })
  assert.equal(res.status, 400)
  assert.deepEqual(await res.json(), { error: 'Nothing was saved. Check Full sync interval. The value must be a whole number from 1 to 90.', code: 'invalid_setting' })
}))

test('a save that fails partway changes nothing, and the next save works', () => withApp(async (app, cookie) => {
  app.db.exec(`CREATE TRIGGER refuse_edits BEFORE INSERT ON settings WHEN NEW.key = 'edits' BEGIN SELECT RAISE(ABORT, 'refused'); END`)
  const failed = await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 14 }, { key: 'edits', value: 'original' }] })
  assert.equal(failed.status, 500)
  assert.deepEqual(storedRows(app), [])
  app.db.exec('DROP TRIGGER refuse_edits')
  const saved = await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 14 }, { key: 'edits', value: 'original' }] })
  assert.equal(saved.status, 200)
  assert.equal(storedRows(app).length, 2)
}))

test('a key that is not a setting gets 400 invalid_setting, even one an object has', () => withApp(async (app, cookie) => {
  for (const key of ['nope', '__proto__', 'toString', 'full_sync_days']) {
    const res = await put(app, cookie, { settings: [{ key, value: 14 }] })
    assert.equal(res.status, 400, key)
    const { error, code } = await res.json() as { error: string, code: string }
    assert.equal(code, 'invalid_setting', key)
    assert.ok(error.startsWith(`Nothing was saved. Pawlaroid has no setting called "${key}". The settings are: photoPath, `), error)
  }
  assert.deepEqual(storedRows(app), [])
}))

test('a body that is not a list of settings gets 400 and saves nothing', () => withApp(async (app, cookie) => {
  const twice = { key: 'videos', value: false }
  for (const body of [{}, { settings: 'videos' }, { settings: {} }, { settings: [] }, { settings: [null] }, { settings: ['videos'] }, { settings: [[]] },
    { settings: [{ value: 14 }] }, { settings: [{ key: 7, value: 14 }] }, { settings: [twice, twice] }, { settings: [{ key: 'videos' }] }]) {
    const res = await put(app, cookie, body)
    assert.equal(res.status, 400, JSON.stringify(body))
  }
  assert.equal((await put(app, cookie, [])).status, 400)
  assert.deepEqual(storedRows(app), [])
}))

test('someone who is not an admin gets 403 admin_required for a files setting, beside ones they can change, and nothing is saved', () => withApp(async (app) => {
  const sam = await signInAsSam(app)
  const res = await put(app, sam, { settings: [{ key: 'fullSyncDays', value: 14 }, { key: 'maxFileSizeBytes', value: 2 * 1024 ** 3 }] })
  assert.equal(res.status, 403)
  assert.deepEqual(await res.json(), { error: 'Only an admin can change Largest file.', code: 'admin_required' })
  assert.deepEqual(storedRows(app), [])
}))

test('the admin error wins over a bad value for someone who is not an admin', () => withApp(async (app) => {
  const sam = await signInAsSam(app)
  const res = await put(app, sam, { settings: [{ key: 'fullSyncDays', value: 0 }, { key: 'photoPath', value: '/' }] })
  assert.equal(res.status, 403)
}))

test('an admin saves a server-wide setting with no user, and saving it twice keeps one row', () => withApp(async (app, cookie) => {
  assert.equal((await put(app, cookie, { settings: [{ key: 'maxFileSizeBytes', value: 2 * 1024 ** 3 }] })).status, 200)
  assert.equal((await put(app, cookie, { settings: [{ key: 'maxFileSizeBytes', value: 3 * 1024 ** 3 }] })).status, 200)
  assert.deepEqual(storedRows(app), [{ user_id: null, key: 'max_file_size_bytes', value: String(3 * 1024 ** 3) }])
  assert.equal(valuesOf(await sectionsOf(app, await signInAsSam(app))).maxFileSizeBytes, 3 * 1024 ** 3)
}))

test('two accounts can save different values for the same setting', () => withApp(async (app, cookie) => {
  const sam = await signInAsSam(app)
  await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 14 }] })
  await put(app, sam, { settings: [{ key: 'fullSyncDays', value: 30 }] })
  await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 21 }] })
  await put(app, cookie, { settings: [{ key: 'fullSyncDays', value: 14 }] })
  assert.equal(valuesOf(await sectionsOf(app, cookie)).fullSyncDays, 14)
  assert.equal(valuesOf(await sectionsOf(app, sam)).fullSyncDays, 30)
  assert.equal(storedRows(app).length, 2)
}))

test('saving settings with no session gets 401', () => withApp(async (app) => {
  assert.equal((await put(app, undefined, { settings: [{ key: 'videos', value: false }] })).status, 401)
}))
