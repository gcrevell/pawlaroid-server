import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { setTimeouts } from '../server/timeouts.ts'

const quietMs = 800
const chunkGapMs = 100
const chunks = 12

async function withServer(run: (port: number) => Promise<void>): Promise<void> {
  const server = createServer((req, res) => {
    let received = 0
    req.on('data', (chunk: Buffer) => { received += chunk.length })
    req.on('end', () => res.end(`got ${received}`))
  })
  setTimeouts(server, quietMs)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await run((server.address() as AddressInfo).port)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

function startUpload(port: number): { socket: ReturnType<typeof connect>, reply: Promise<string>, closed: Promise<void> } {
  const socket = connect(port, '127.0.0.1')
  socket.write('POST / HTTP/1.1\r\nHost: localhost\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n')
  let text = ''
  socket.on('data', (data) => { text += data.toString() })
  const closed = new Promise<void>((resolve) => socket.on('close', () => resolve()))
  return { socket, reply: closed.then(() => text), closed }
}

test('sets the timeouts on a server', () => {
  const server = createServer()
  setTimeouts(server)
  assert.equal(server.requestTimeout, 0)
  assert.equal(server.headersTimeout, 60_000)
  assert.equal(server.timeout, 120_000)
})

test('lets a request run longer than the quiet time while it keeps sending', async () => {
  await withServer(async (port) => {
    const { socket, reply } = startUpload(port)
    const started = Date.now()
    for (let i = 0; i < chunks; i++) {
      socket.write('4\r\nabcd\r\n')
      await sleep(chunkGapMs)
    }
    socket.end('0\r\n\r\n')
    const text = await reply
    assert.ok(Date.now() - started > quietMs)
    assert.match(text, /200 OK/)
    assert.match(text, new RegExp(`got ${chunks * 4}$`))
  })
})

test('closes a request that stops sending', { timeout: 10_000 }, async () => {
  await withServer(async (port) => {
    const { socket, reply } = startUpload(port)
    socket.write('4\r\nabcd\r\n')
    const text = await reply
    assert.doesNotMatch(text, /200 OK/)
  })
})
