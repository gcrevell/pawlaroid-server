import type { OutgoingHttpHeaders, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

export async function sendStream(res: ServerResponse, status: number, headers: OutgoingHttpHeaders, stream: AsyncIterable<string>): Promise<void> {
  if (res.destroyed) return
  const gzip = acceptsGzip(res.req.headers['accept-encoding'])
  res.writeHead(status, { ...headers, Vary: 'Accept-Encoding', ...(gzip ? { 'Content-Encoding': 'gzip' } : {}) })
  try {
    await (gzip ? pipeline(stream, createGzip({ level: 1 }), res) : pipeline(stream, res))
  } catch (err) {
    const clientLeft = (err as NodeJS.ErrnoException).code === 'ERR_STREAM_PREMATURE_CLOSE'
    if (!clientLeft) throw err
  }
}

function acceptsGzip(acceptEncoding = ''): boolean {
  return acceptEncoding.split(',').some((encoding) => {
    const [name, q] = encoding.toLowerCase().split(';').map((part) => part.trim())
    return name === 'gzip' && !/^q=0(\.0*)?$/.test(q ?? '')
  })
}
