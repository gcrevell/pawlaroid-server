import type { IncomingMessage } from 'node:http'
import type { Credential } from '../sessions/current-session.ts'
import type { UserRow } from './v1/user-response.ts'

export interface ApiRequest {
  req: IncomingMessage
  url: URL
  ip: string
  params: Record<string, string>
  json: () => Promise<Record<string, unknown>>
  user: UserRow | undefined
  sessionId: number | undefined
  deviceId: number | null | undefined
  via: Credential['via'] | undefined
}

export function signedIn(request: ApiRequest): { user: UserRow; sessionId: number; deviceId: number | null; via: Credential['via'] } {
  const { user, sessionId, deviceId, via } = request
  if (user === undefined || sessionId === undefined || deviceId === undefined || via === undefined) throw new Error('This route needs auth set to user or admin to know who is signed in.')
  return { user, sessionId, deviceId, via }
}

export function signedInDevice(request: ApiRequest): { user: UserRow; sessionId: number; deviceId: number; via: Credential['via'] } {
  const { deviceId, ...rest } = signedIn(request)
  if (deviceId === null) throw new Error('This route needs auth set to device to know which device sent the request.')
  return { ...rest, deviceId }
}
