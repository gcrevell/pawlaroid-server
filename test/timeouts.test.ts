import { strict as assert } from 'node:assert'
import { EventEmitter, once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { connect, type AddressInfo, type Socket } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { setTimeouts } from '../server/timeouts.ts'

const quietMs = 1000
const chunkGapMs = 50
const chunks = 30

function echoServer(): { server: Server, reads: EventEmitter } {
  const reads = new EventEmitter()
  const server = createServer((req, res) => {
    let received = 0
    req.on('data', (chunk: Buffer) => {
      received += chunk.length
      reads.emit('read')
    })
    req.on('end', () => res.end(`got ${received}`))
  })
  return { server, reads }
}

async function withUpload(server: Server, run: (socket: Socket, reply: Promise<string>) => Promise<void>): Promise<void> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const socket = connect((server.address() as AddressInfo).port, '127.0.0.1')
  socket.write('POST / HTTP/1.1\r\nHost: localhost\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n')
  let text = ''
  socket.on('data', (data) => { text += data.toString() })
  const reply = new Promise<string>((resolve) => socket.on('close', () => resolve(text)))
  try {
    await run(socket, reply)
  } finally {
    socket.destroy()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

test('sets the timeouts on a server', () => {
  const server = createServer({ requestTimeout: 5000, headersTimeout: 1000 })
  setTimeouts(server)
  assert.equal(server.requestTimeout, 0)
  assert.equal(server.headersTimeout, 60_000)
  assert.equal(server.timeout, 120_000)
})

test('lets a request outlast the quiet time while it keeps sending', async () => {
  const { server, reads } = echoServer()
  setTimeouts(server, quietMs)
  await withUpload(server, async (socket, reply) => {
    const started = Date.now()
    for (let i = 0; i < chunks; i++) {
      const read = once(reads, 'read')
      socket.write('4\r\nabcd\r\n')
      await read
      await sleep(chunkGapMs)
    }
    socket.end('0\r\n\r\n')
    const text = await reply
    assert.ok(Date.now() - started > quietMs)
    assert.match(text, /200 OK/)
    assert.match(text, new RegExp(`got ${chunks * 4}$`))
  })
})

test('closes a request that stops sending', async () => {
  const { server, reads } = echoServer()
  setTimeouts(server, 500)
  await withUpload(server, async (socket, reply) => {
    const read = once(reads, 'read')
    socket.write('4\r\nabcd\r\n')
    await read
    const deadline = new AbortController()
    try {
      const text = await Promise.race([
        reply,
        sleep(5000, undefined, { signal: deadline.signal }).then(() => { throw new Error('The connection was still open 5 seconds after it went quiet.') }, () => reply),
      ])
      assert.doesNotMatch(text, /200 OK/)
    } finally {
      deadline.abort()
    }
  })
})
