import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { get, type IncomingMessage } from 'node:http'
import { mock, test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { Route } from '../server/api/route.ts'
import { v1Routes } from '../server/api/v1/routes.ts'
import { addAsset, addAssetFile } from './helpers/add-asset.ts'
import { addDevice, addDeviceSession } from './helpers/add-device.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

const alex = 1
const sam = 2

type List = (headers?: Record<string, string>) => Promise<Response>

async function withApp(run: (app: StartedApp, list: List) => Promise<void>): Promise<void> {
  const app = await startApp({ routes: v1Routes, now: () => 0 })
  try {
    await createAccount(app)
    app.db.prepare(`INSERT INTO users (username, password_hash, is_admin, created_at) VALUES ('sam', 'x', 0, 0)`).run()
    const token = addDeviceSession(app.db, alex, addDevice(app.db, alex), 0)
    await run(app, (headers = {}) => fetch(`${app.base}/api/v1/assets`, { headers: { Authorization: `Bearer ${token}`, ...headers } }))
  } finally {
    await app.close()
  }
}

function addAssets(app: StartedApp, count: number): number[] {
  app.db.exec('BEGIN')
  const ids = Array.from({ length: count }, () => {
    addAsset(app.db, sam)
    return addAsset(app.db, alex)
  })
  app.db.exec('COMMIT')
  return ids
}

async function listedIds(res: Response): Promise<number[]> {
  assert.equal(res.status, 200)
  return ((await res.json()) as { assets: { id: number }[] }).assets.map(({ id }) => id)
}

async function withStream(stream: (req: IncomingMessage) => AsyncIterable<string> | Promise<AsyncIterable<string>>, run: (app: StartedApp, logged: () => string) => Promise<void>): Promise<void> {
  const routes: Route[] = [{ method: 'GET', path: '/api/stream', auth: 'public', handle: async ({ req }) => ({ stream: await stream(req) }) }]
  const app = await startApp({ routes })
  const write = mock.method(process.stderr, 'write', () => true)
  try {
    await run(app, () => write.mock.calls.map((call) => String(call.arguments[0])).join(''))
  } finally {
    mock.restoreAll()
    await app.close()
  }
}

test('1,200 assets arrive once each by id, without another account’s', () => withApp(async (app, list) => {
  const ids = addAssets(app, 1200)
  const res = await list()
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.deepEqual(await listedIds(res), ids)
}))

test('a last page that is exactly full still ends in valid JSON', () => withApp(async (app, list) => {
  const ids = addAssets(app, 500)
  assert.deepEqual(await listedIds(await list()), ids)
}))

test('an account with no photos gets an empty list', () => withApp(async (app, list) => {
  addAsset(app.db, sam)
  assert.deepEqual(await (await list()).json(), { assets: [] })
}))

test('an asset has the lookup’s shape, with only its stored files', () => withApp(async (app, list) => {
  const id = addAsset(app.db, alex, { cloudId: 'cloud-1', localId: 'local-1' })
  addAssetFile(app.db, id, { type: 'photo', sha256: Buffer.alloc(32, 0xab), storedAt: 5 })
  addAssetFile(app.db, id, { type: 'pairedVideo' })
  assert.deepEqual(await (await list()).json(), {
    assets: [{ cloudId: 'cloud-1', localId: 'local-1', id, modifiedAt: null, files: [{ type: 'photo', sha256: 'ab'.repeat(32), isNewest: true }] }],
  })
}))

test('the list is gzipped only for a client that accepts it, and unzips to the same JSON', () => withApp(async (app, list) => {
  addAssets(app, 600)
  const plain = await list({ 'Accept-Encoding': 'identity' })
  assert.equal(plain.headers.get('content-encoding'), null)
  assert.equal(plain.headers.get('vary'), 'Accept-Encoding')
  const text = await plain.text()
  for (const [accepted, encoding] of [['gzip, deflate, br', 'gzip'], ['br, GZIP;q=1.0', 'gzip'], ['gzip;q=0, br', null], ['deflate, br', null]] as const) {
    const res = await list({ 'Accept-Encoding': accepted })
    assert.equal(res.headers.get('content-encoding'), encoding, accepted)
    assert.equal(await res.text(), text, accepted)
  }
}))

test('a cookie session gets 403 device_token_required', () => withApp(async (app) => {
  const cookie = sessionToken(await signIn(app))
  const res = await fetch(`${app.base}/api/v1/assets`, { headers: { Cookie: `pawlaroid_session=${cookie}` } })
  assert.equal(res.status, 403)
  assert.equal(((await res.json()) as { code: string }).code, 'device_token_required')
}))

for (const encoding of ['identity', 'gzip']) {
  test(`a client that disconnects partway stops the reading and logs nothing (${encoding})`, { timeout: 10_000 }, async () => {
    const stopped = Promise.withResolvers<void>()
    async function* endless(): AsyncGenerator<string> {
      try {
        while (true) {
          yield 'more '.repeat(20_000)
          await setImmediate()
        }
      } finally {
        stopped.resolve()
      }
    }
    await withStream(endless, async (app, logged) => {
      const req = get(`${app.base}/api/stream`, { headers: { 'Accept-Encoding': encoding } })
      const [res] = await once(req, 'response') as [IncomingMessage]
      await once(res, 'data')
      req.destroy()
      await stopped.promise
      await fetch(`${app.base}/api/other`)
      assert.equal(logged(), '')
    })
  })

  test(`a client that has left before the stream starts reads nothing and logs nothing (${encoding})`, { timeout: 10_000 }, async () => {
    const arrived = Promise.withResolvers<void>()
    const left = Promise.withResolvers<void>()
    let read = false
    async function* unwanted(): AsyncGenerator<string> {
      read = true
      yield 'more'
      await setImmediate()
    }
    const late = async (req: IncomingMessage): Promise<AsyncIterable<string>> => {
      arrived.resolve()
      await once(req.socket, 'close')
      left.resolve()
      return unwanted()
    }
    await withStream(late, async (app, logged) => {
      const req = get(`${app.base}/api/stream`, { headers: { 'Accept-Encoding': encoding } })
      req.on('error', () => {})
      await arrived.promise
      req.destroy()
      await left.promise
      await fetch(`${app.base}/api/other`)
      assert.equal(logged(), '')
      assert.equal(read, false)
    })
  })

  test(`a list that fails partway is cut off and logged (${encoding})`, { timeout: 10_000 }, async () => {
    async function* failing(): AsyncGenerator<string> {
      yield '{"assets":['
      await setImmediate()
      throw new Error('The second page failed.')
    }
    await withStream(failing, async (app, logged) => {
      await assert.rejects(fetch(`${app.base}/api/stream`, { headers: { 'Accept-Encoding': encoding } }).then((res) => res.text()))
      assert.match(logged(), /^GET \/api\/stream failed\. Error: The second page failed\./)
    })
  })
}
