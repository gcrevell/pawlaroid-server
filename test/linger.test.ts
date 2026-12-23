import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { connect } from 'node:net'
import { mock, test } from 'node:test'
import type { Route } from '../server/api/route.ts'
import { HttpError } from '../server/api/http-error.ts'
import { startApp } from './helpers/start-app.ts'

const megabytes = Buffer.alloc(5 * 1024 * 1024)
const attempts = 20

const routes: Route[] = [
  { method: 'PUT', path: '/api/refuse', auth: 'public', handle: () => { throw new HttpError(403, 'Not for you.', { Connection: 'close' }, 'not_for_you') } },
  { method: 'PUT', path: '/refuse-text', auth: 'public', handle: () => { throw new HttpError(403, 'Not for you.', { Connection: 'close' }) } },
  { method: 'PUT', path: '/api/answer', auth: 'public', handle: () => ({ headers: { connection: 'close' }, body: { ok: true } }) },
  { method: 'PUT', path: '/api/answer-empty', auth: 'public', handle: () => ({ status: 204, headers: { Connection: 'close' } }) },
  {
    method: 'PUT',
    path: '/api/refuse-in-loop',
    auth: 'public',
    handle: async (request) => {
      for await (const chunk of request.req) {
        if (Buffer.isBuffer(chunk)) throw new HttpError(403, 'Not for you.', { Connection: 'close' }, 'not_for_you')
      }
      return {}
    },
  },
  {
    method: 'PUT',
    path: '/api/fail-partway',
    auth: 'public',
    handle: async (request) => {
      await once(request.req, 'data')
      throw new Error('Failed partway through the body.')
    },
  },
]

async function sendMany(path: string, expected: { status: number, text: string }): Promise<void> {
  const app = await startApp({ routes })
  try {
    for (let i = 0; i < attempts; i++) {
      const res = await fetch(`${app.base}${path}`, { method: 'PUT', body: megabytes })
      assert.equal(res.status, expected.status)
      assert.equal(res.headers.get('connection'), 'close')
      assert.equal(await res.text(), expected.text)
    }
  } finally {
    await app.close()
  }
}

test('a client still sending a large body gets a JSON error that closes the connection', () => sendMany('/api/refuse', { status: 403, text: '{"error":"Not for you.","code":"not_for_you"}\n' }))

test('a client still sending a large body gets a plain text error that closes the connection', () => sendMany('/refuse-text', { status: 403, text: 'Not for you.\n' }))

test('a client still sending a large body gets a handler’s own answer that closes the connection, however the header is spelled', () => sendMany('/api/answer', { status: 200, text: '{"ok":true}\n' }))

test('a client still sending a large body gets an answer with no body that closes the connection', () => sendMany('/api/answer-empty', { status: 204, text: '' }))

test('a handler that stops reading its body by throwing still gets its answer to a client that is still sending', () => sendMany('/api/refuse-in-loop', { status: 403, text: '{"error":"Not for you.","code":"not_for_you"}\n' }))

test('a client that sends its whole body before reading anything gets the answer', { timeout: 5000 }, async () => {
  const app = await startApp({ routes })
  try {
    const body = Buffer.alloc(16 * 1024 * 1024)
    const socket = connect(Number(new URL(app.base).port), '127.0.0.1')
    let received = ''
    socket.setEncoding('utf8')
    socket.on('error', () => {})
    socket.write(`PUT /api/refuse HTTP/1.1\r\nHost: x\r\nContent-Length: ${body.length}\r\n\r\n`)
    await new Promise((resolve) => socket.write(body, resolve))
    socket.on('data', (data: string) => { received += data })
    await once(socket, 'close')
    assert.match(received, /^HTTP\/1\.1 403 Forbidden\r\n/)
    assert.match(received, /\{"error":"Not for you\.","code":"not_for_you"\}\n$/)
  } finally {
    await app.close()
  }
})

test('a handler that fails partway through a large body gets a 500 that closes the connection', async () => {
  mock.method(process.stderr, 'write', () => true)
  try {
    await sendMany('/api/fail-partway', { status: 500, text: '{"error":"Something went wrong on the server. Its log has the details."}\n' })
  } finally {
    mock.restoreAll()
  }
})

test('a client that never stops sending gets the answer and then the connection is closed', { timeout: 10_000 }, async () => {
  const app = await startApp({ routes })
  try {
    const socket = connect(Number(new URL(app.base).port), '127.0.0.1')
    let received = ''
    socket.setEncoding('utf8')
    socket.on('data', (data: string) => { received += data })
    socket.on('error', () => {})
    socket.write('PUT /api/refuse HTTP/1.1\r\nHost: x\r\nContent-Length: 1000000000\r\n\r\n')
    const keepSending = setInterval(() => socket.write(megabytes.subarray(0, 64 * 1024)), 1)
    await new Promise((resolve) => socket.once('close', resolve))
    clearInterval(keepSending)
    assert.match(received, /^HTTP\/1\.1 403 Forbidden\r\n/)
    assert.match(received, /\{"error":"Not for you\.","code":"not_for_you"\}\n$/)
  } finally {
    await app.close()
  }
})
