import { strict as assert } from 'node:assert'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { open, type FileHandle } from 'node:fs/promises'
import { connect, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import { setImmediate } from 'node:timers/promises'
import { after, before, beforeEach, test, type TestContext } from 'node:test'
import { incomingDir, openPhotosDir } from '../server/photos/photos-dir.ts'
import { receiveFile, type DeclaredFile } from '../server/photos/receive-file.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

interface Settled {
  path?: string
  error?: unknown
  files: string[]
}

const photosDir = mkdtempSync(join(tmpdir(), 'pawlaroid-receive-'))
const incoming = incomingDir(photosDir)
const photo = Buffer.from('a photo')

let app: StartedApp
let declared: DeclaredFile
let settled: PromiseWithResolvers<Settled>

before(async () => {
  app = await startApp({
    routes: [{
      method: 'PUT',
      path: '/api/test/file',
      auth: 'public',
      handle: async ({ req }) => {
        try {
          const path = await receiveFile(req, photosDir, declared)
          settled.resolve({ path, files: readdirSync(incoming) })
          return { status: 201 }
        } catch (error) {
          settled.resolve({ error, files: readdirSync(incoming) })
          throw error
        }
      },
    }],
  })
})

beforeEach(() => {
  openPhotosDir(photosDir)
  declared = declare(photo)
  settled = Promise.withResolvers()
})

after(async () => {
  await app.close()
  rmSync(photosDir, { recursive: true, force: true })
})

function declare(bytes: Buffer): DeclaredFile {
  return { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

function put(bytes: Buffer): Promise<Response> {
  const chunkSize = 70_001
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += chunkSize) controller.enqueue(bytes.subarray(at, at + chunkSize))
      controller.close()
    },
  })
  const init: RequestInit & { duplex: 'half' } = { method: 'PUT', body, duplex: 'half' }
  return fetch(`${app.base}/api/test/file`, init)
}

function startUpload(contentLength: number, firstBytes: Buffer): Socket {
  const socket = connect(Number(new URL(app.base).port), '127.0.0.1')
  socket.write(`PUT /api/test/file HTTP/1.1\r\nHost: localhost\r\nContent-Length: ${contentLength}\r\n\r\n`)
  socket.write(firstBytes)
  return socket
}

async function assertRefused(res: Response, status: number, error: string, code: string): Promise<void> {
  assert.equal(res.status, status)
  assert.deepEqual(await res.json(), { error, code })
  assert.deepEqual((await settled.promise).files, [])
}

async function assertDropIsQuiet(t: TestContext, drop: (socket: Socket) => void): Promise<void> {
  const stderr = t.mock.method(process.stderr, 'write', () => true)
  const socket = startUpload(photo.length, photo.subarray(0, 3))
  await t.waitFor(() => assert.deepEqual(readdirSync(incoming).map((name) => statSync(join(incoming, name)).size), [3]))
  drop(socket)
  assert.deepEqual((await settled.promise).files, [])
  await setImmediate()
  assert.deepEqual(stderr.mock.calls.map((call) => call.arguments[0]), [])
  socket.destroy()
}

test('a file of a few megabytes, sent in pieces, lands in .incoming/ with the same bytes', async () => {
  const video = randomBytes(5_000_000)
  declared = declare(video)
  assert.equal((await put(video)).status, 201)
  const { path = '', files } = await settled.promise
  assert.deepEqual(files.map((name) => join(incoming, name)), [path])
  assert.ok(readFileSync(path).equals(video))
})

test('a body longer than declared gets a 413 and a closed connection without waiting for the rest', async () => {
  const answer = await text(startUpload(1_000_000, Buffer.concat([photo, Buffer.from('!')])))
  assert.match(answer, /^HTTP\/1\.1 413 /)
  assert.match(answer, /\r\nConnection: close\r\n/)
  assert.ok(answer.includes('{"error":"The file is larger than its declared size.","code":"body_too_long"}'))
  assert.deepEqual((await settled.promise).files, [])
})

test('a body shorter than declared gets a 400, even when its hash matches', async () => {
  declared = { ...declare(photo), size: photo.length + 1 }
  await assertRefused(await put(photo), 400, 'The file is smaller than its declared size.', 'size_mismatch')
})

test('a body with the wrong hash gets a 422', async () => {
  await assertRefused(await put(Buffer.from('a phony')), 422, "The file didn't match its checksum.", 'checksum_mismatch')
})

test('a dropped connection leaves no file and nothing in the log', async (t) => {
  await assertDropIsQuiet(t, (socket) => socket.destroy())
})

test('a connection closed politely partway leaves no file and nothing in the log', async (t) => {
  await assertDropIsQuiet(t, (socket) => socket.end())
})

test('a disk error reaches the caller as it is, with the file closed and deleted', async (t) => {
  const diskFull = Object.assign(new Error('ENOSPC: no space left on device, fsync'), { code: 'ENOSPC' })
  const probe = await open(import.meta.filename)
  const handles: FileHandle[] = []
  t.mock.method(Object.getPrototypeOf(probe) as FileHandle, 'sync', function (this: FileHandle) {
    handles.push(this)
    return Promise.reject(diskFull)
  })
  await probe.close()
  t.mock.method(process.stderr, 'write', () => true)

  assert.equal((await put(photo)).status, 500)
  const { error, files } = await settled.promise
  assert.equal(error, diskFull)
  assert.deepEqual(files, [])
  assert.deepEqual(handles.map((handle) => handle.fd), [-1])
})
