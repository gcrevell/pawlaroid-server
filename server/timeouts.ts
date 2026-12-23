import type { Server } from 'node:http'

export function setTimeouts(server: Server, quietMs = 120_000): void {
  server.requestTimeout = 0
  server.headersTimeout = 60_000
  server.setTimeout(quietMs)
}
