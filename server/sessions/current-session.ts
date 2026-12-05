import type { IncomingHttpHeaders } from 'node:http'
import type { AppContext } from '../api/app-context.ts'
import type { SessionCookies } from './session-cookie.ts'
import { deleteSession, findSession, sessionLifetime } from './sessions.ts'

type Session = NonNullable<ReturnType<typeof findSession>>

export type CurrentSession = { token: string; session: Session } | { token: string | undefined; session: undefined }

export type Credential = { via: 'bearer' | 'cookie'; token: string | undefined }

export function credentialFrom(headers: IncomingHttpHeaders, cookies: SessionCookies): Credential {
  if (headers.authorization === undefined) return { via: 'cookie', token: cookies.tokenFrom(headers.cookie) }
  const [scheme, token, ...extra] = headers.authorization.trim().split(/\s+/)
  const isBearer = scheme?.toLowerCase() === 'bearer' && token !== undefined && token !== '' && extra.length === 0
  return { via: 'bearer', token: isBearer ? token : undefined }
}

export function currentSession(token: string | undefined, { db, now }: Pick<AppContext, 'db' | 'now'>): CurrentSession {
  const session = token === undefined ? undefined : findSession(db, token)
  if (token === undefined || session === undefined) return { token, session: undefined }
  if (now() - session.lastUsedAt <= sessionLifetime) return { token, session }
  deleteSession(db, session.sessionId)
  return { token, session: undefined }
}
