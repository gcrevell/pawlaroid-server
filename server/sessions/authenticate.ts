import type { ApiRequest } from '../api/api-request.ts'
import type { AppContext } from '../api/app-context.ts'
import { HttpError } from '../api/http-error.ts'
import type { Route } from '../api/route.ts'
import { credentialFrom, currentSession } from './current-session.ts'
import { touchInterval, touchSession } from './sessions.ts'

export function authenticate(route: Route, request: ApiRequest, context: AppContext): string | undefined {
  const auth = route.auth ?? 'user'
  if (auth === 'public') return undefined

  const { db, now, cookies } = context
  const { via, token: credentialToken } = credentialFrom(request.req.headers, cookies)
  const current = currentSession(credentialToken, context)
  const closing = auth === 'device' ? { Connection: 'close' } : {}
  if (current.session === undefined) {
    throw new HttpError(401, 'Sign in first.', { ...(via === 'cookie' && current.token !== undefined ? { 'Set-Cookie': cookies.cleared } : {}), ...closing })
  }
  const { token, session } = current
  if (auth === 'admin' && session.user.is_admin !== 1) throw new HttpError(403, 'Only an admin can do that.')
  if (auth === 'device' && session.deviceId === null) throw new HttpError(403, 'Upload photos from the Pawlaroid app.', closing, 'device_token_required')

  request.user = session.user
  request.sessionId = session.sessionId
  request.deviceId = session.deviceId
  request.via = via
  if (now() - session.lastUsedAt < touchInterval) return undefined
  touchSession(db, session.sessionId, now())
  return via === 'cookie' ? cookies.set(token) : undefined
}
