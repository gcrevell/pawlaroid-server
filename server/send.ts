import type { OutgoingHttpHeaders, ServerResponse } from 'node:http'

const lingerMs = 2000

// An answer that closes the connection while the client is still sending would reset it, and the client would lose the answer.
// So send the whole answer first, then read and drop what the client sends until it stops or lingerMs passes.
export function send(res: ServerResponse, status: number, headers: OutgoingHttpHeaders, body: string | Buffer = ''): void {
  const { req } = res
  const closing = Object.entries(headers).some(([name, value]) => name.toLowerCase() === 'connection' && String(value).toLowerCase() === 'close')
  if (!closing || req.complete) {
    res.writeHead(status, headers)
    res.end(body)
    return
  }
  res.writeHead(status, status === 204 || status === 304 ? headers : { ...headers, 'Content-Length': Buffer.byteLength(body) })
  res.write(body)
  res.flushHeaders()
  const stop = (): void => {
    clearTimeout(timer)
    for (const event of ['end', 'close', 'error']) req.off(event, stop)
    res.off('close', stop)
    req.pause()
    res.end()
  }
  const timer = setTimeout(stop, lingerMs).unref()
  for (const event of ['end', 'close', 'error']) req.on(event, stop)
  res.on('close', stop)
  req.resume()
}
