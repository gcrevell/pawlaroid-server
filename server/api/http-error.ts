import type { OutgoingHttpHeaders } from 'node:http'

export class HttpError extends Error {
  readonly status: number
  readonly headers: OutgoingHttpHeaders
  readonly code: string | undefined
  constructor(status: number, message: string, headers: OutgoingHttpHeaders = {}, code?: string) {
    super(message)
    this.status = status
    this.headers = headers
    this.code = code
  }
}
