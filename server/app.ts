import { readFile } from 'node:fs/promises'
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { hasAccounts } from './accounts/has-accounts.ts'
import type { ApiRequest } from './api/api-request.ts'
import type { ApiResponse } from './api/api-response.ts'
import type { AppContext } from './api/app-context.ts'
import { clientAddress } from './api/client-address.ts'
import { isCrossSite } from './api/cross-site.ts'
import { HttpError } from './api/http-error.ts'
import { matchPath } from './api/match-path.ts'
import { readJson } from './api/read-json.ts'
import type { Route } from './api/route.ts'
import { freeBytes as freeBytesOf } from './photos/free-bytes.ts'
import { defaultSettings } from './settings/default-settings.ts'
import type { Settings } from './settings/settings.ts'
import { authenticate } from './sessions/authenticate.ts'
import { currentSession } from './sessions/current-session.ts'
import { createPairingCodes } from './sessions/pairing-codes.ts'
import { send } from './send.ts'
import { sendStream } from './send-stream.ts'
import { sessionCookies } from './sessions/session-cookie.ts'
import { createSignInLimiter } from './sessions/sign-in-limiter.ts'
import { listWebFiles, type WebFile } from './web-files.ts'

const signedInPages = new Set(['/dashboard', '/settings', '/settings/backup-settings', '/settings/devices'])

export interface AppOptions {
  routes: Route[]
  db: DatabaseSync
  photosDir: string
  webDir?: string
  setupCode?: string
  now?: () => number
  freeBytes?: AppContext['freeBytes']
  settings?: Settings
}

export function createApp(options: AppOptions): (req: IncomingMessage, res: ServerResponse) => void {
  const { db, photosDir, setupCode, now = Date.now, freeBytes = freeBytesOf, settings = defaultSettings } = options
  const context: AppContext = {
    db,
    photosDir,
    setupCode,
    now,
    freeBytes,
    settings,
    cookies: sessionCookies(settings),
    signInLimiter: createSignInLimiter(now),
    pairingCodes: createPairingCodes(now),
  }
  const webFiles = options.webDir === undefined ? new Map<string, WebFile>() : listWebFiles(options.webDir)
  return (req, res) => {
    respond(options.routes, webFiles, context, req, res).catch((err: unknown) => {
      process.stderr.write(`${req.method} ${req.url} failed. ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`)
      if (res.headersSent) res.destroy()
      else sendError(res, pathnameOf(req), 500, 'Something went wrong on the server. Its log has the details.', { Connection: 'close' })
    })
  }
}

async function respond(allRoutes: Route[], webFiles: Map<string, WebFile>, context: AppContext, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const pathname = pathnameOf(req)
  if (req.method === 'GET' && pathname === '/') return sendHome(req, res, context)
  const redirect = req.method === 'GET' || req.method === 'HEAD' ? accountPageRedirect(pathname, context.db) : undefined
  if (redirect !== undefined) {
    return send(res, 302, { Location: redirect })
  }
  const signedInPage = signedInPages.has(pathname)
  if ((req.method === 'GET' || req.method === 'HEAD') && signedInPage && !signedInOrRedirect(req, res, context)) return
  const webFile = webFiles.get(pathname)
  if (webFile !== undefined) return sendWebFile(req, res, pathname, webFile, signedInPage ? { 'Cache-Control': 'no-store' } : {})
  if (isCrossSite(req)) return sendError(res, pathname, 403, 'Pawlaroid only accepts this from its own pages.')

  const matches = allRoutes
    .flatMap((route) => {
      const params = matchPath(route.path, pathname)
      return params === undefined ? [] : [{ route, params }]
    })
    .sort((a, b) => Object.keys(a.params).length - Object.keys(b.params).length)
  const match = matches.find((candidate) => candidate.route.method === req.method)
  if (match === undefined) {
    if (matches.length === 0) return sendError(res, pathname, 404, `There's nothing at ${pathname}.`)
    const allowed = [...new Set(matches.map((candidate) => candidate.route.method))]
    return sendError(res, pathname, 405, `${pathname} only answers ${allowed.join(' and ')}.`, { Allow: allowed.join(', ') })
  }
  const { route, params } = match
  try {
    const request = apiRequest(req, context, params)
    const refreshedCookie = authenticate(route, request, context)
    await sendResponse(res, withCookie(await route.handle(request, context), refreshedCookie))
  } catch (err) {
    if (err instanceof HttpError) return sendError(res, pathname, err.status, err.message, err.headers, err.code)
    throw err
  }
}

function sendHome(req: IncomingMessage, res: ServerResponse, context: AppContext): void {
  if (signedInOrRedirect(req, res, context)) sendText(res, 200, 'hello world\n')
}

function signedInOrRedirect(req: IncomingMessage, res: ServerResponse, context: AppContext): boolean {
  const { token, session } = currentSession(context.cookies.tokenFrom(req.headers.cookie), context)
  if (session !== undefined) return true
  send(res, 302, { Location: '/auth/login', ...(token === undefined ? {} : { 'Set-Cookie': context.cookies.cleared }) })
  return false
}

function accountPageRedirect(pathname: string, db: DatabaseSync): string | undefined {
  if (pathname === '/auth/login') return hasAccounts(db) ? undefined : '/auth/setup'
  if (pathname === '/auth/setup') return hasAccounts(db) ? '/auth/login' : undefined
  return undefined
}

function withCookie(response: ApiResponse, cookie: string | undefined): ApiResponse {
  if (cookie === undefined || Object.keys(response.headers ?? {}).some((name) => name.toLowerCase() === 'set-cookie')) return response
  return { ...response, headers: { ...response.headers, 'Set-Cookie': cookie } }
}

function apiRequest(req: IncomingMessage, { settings }: AppContext, params: Record<string, string>): ApiRequest {
  let body: Promise<Record<string, unknown>> | undefined
  return {
    req,
    url: new URL(req.url ?? '/', 'http://localhost'),
    ip: clientAddress(req.socket.remoteAddress, req.headers['x-forwarded-for']?.toString(), settings.trustedProxies),
    params,
    json: () => (body ??= readJson(req)),
    user: undefined,
    sessionId: undefined,
    deviceId: undefined,
    via: undefined,
  }
}

function pathnameOf(req: IncomingMessage): string {
  try {
    return new URL(req.url ?? '/', 'http://localhost').pathname
  } catch {
    return req.url ?? '/'
  }
}

function sendError(res: ServerResponse, pathname: string, status: number, message: string, headers: OutgoingHttpHeaders = {}, code?: string): void {
  if (pathname === '/api' || pathname.startsWith('/api/')) sendJson(res, status, code === undefined ? { error: message } : { error: message, code }, headers)
  else sendText(res, status, `${message}\n`, headers)
}

async function sendResponse(res: ServerResponse, { status = 200, headers = {}, body, stream }: ApiResponse): Promise<void> {
  if (stream !== undefined) return sendStream(res, status, headers, stream)
  if (body === undefined) {
    send(res, status, headers)
  } else sendJson(res, status, body, headers)
}

async function sendWebFile(req: IncomingMessage, res: ServerResponse, pathname: string, { file, contentType }: WebFile, headers: OutgoingHttpHeaders = {}): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(res, pathname, 405, `${pathname} only answers GET and HEAD.`, { Allow: 'GET, HEAD' })
  const body = await readFile(file)
  send(res, 200, {
    'Content-Type': contentType,
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "frame-ancestors 'none'",
    ...headers,
  }, body)
}

function sendText(res: ServerResponse, status: number, text: string, headers: OutgoingHttpHeaders = {}): void {
  send(res, status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers }, text)
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: OutgoingHttpHeaders = {}): void {
  send(res, status, { 'Content-Type': 'application/json; charset=utf-8', ...headers }, `${JSON.stringify(body)}\n`)
}
