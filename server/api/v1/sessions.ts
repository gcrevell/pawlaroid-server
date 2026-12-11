import { randomBytes } from 'node:crypto'
import { hashPassword, verifyPassword } from '../../accounts/passwords.ts'
import { createDeviceSession, type DeviceSession } from '../../sessions/device-sessions.ts'
import { createSession, deleteSession } from '../../sessions/sessions.ts'
import { signedIn, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { deviceFields } from '../device-fields.ts'
import { HttpError } from '../http-error.ts'
import { stringFields } from '../string-fields.ts'
import { userResponse, type UserResponse, type UserRow } from './user-response.ts'

// Started when the routes load, so the first unknown username doesn't wait for two hashes.
const dummyHash = hashPassword(randomBytes(16).toString('base64url'))

type TokenSignIn = { user: UserResponse } & DeviceSession

export async function signIn(request: ApiRequest, context: AppContext): Promise<ApiResponse & { body: { user: UserResponse } | TokenSignIn }> {
  const body = await request.json()
  if ('pairingCode' in body) return signInWithPairingCode(request, body, context)
  const { db, now, signInLimiter, cookies } = context
  const { username, password } = stringFields(body, ['username', 'password'])
  const device = 'device' in body ? deviceFields(body) : undefined
  signInLimiter.attempt(request.ip, username)

  const row = db.prepare('SELECT id, username, password_hash, is_admin, is_owner, created_at FROM users WHERE username = ?').get(username) as (UserRow & { password_hash: string }) | undefined
  const account = row !== undefined && row.password_hash !== '' ? row : undefined
  const matches = await verifyPassword(password, account?.password_hash ?? await dummyHash)
  if (account === undefined || !matches) throw new HttpError(401, "That username and password don't match an account.")

  signInLimiter.succeeded(request.ip, username)
  if (device !== undefined) {
    const session = createDeviceSession(db, account.id, device, now())
    return { status: 201, body: { user: userResponse(account), ...session } }
  }
  const token = createSession(db, account.id, now())
  return { status: 201, headers: { 'Set-Cookie': cookies.set(token) }, body: { user: userResponse(account) } }
}

function signInWithPairingCode(request: ApiRequest, body: Record<string, unknown>, { db, now, signInLimiter, pairingCodes }: AppContext): ApiResponse & { body: TokenSignIn } {
  if ('username' in body) throw new HttpError(400, 'Send either a username and password or a pairingCode, not both.')
  const { pairingCode } = stringFields(body, ['pairingCode'])
  const device = deviceFields(body)
  signInLimiter.attempt(request.ip, 'pairing code')

  const redeemed = pairingCodes.redeem(pairingCode)
  const user = redeemed === undefined ? undefined : db.prepare('SELECT id, username, is_admin, is_owner, created_at FROM users WHERE id = ?').get(redeemed.userId) as UserRow | undefined
  if (redeemed === undefined || user === undefined) throw new HttpError(401, 'That pairing code is wrong, used or expired. Make a new one on the Devices page.')

  signInLimiter.succeeded(request.ip, 'pairing code')
  const session = createDeviceSession(db, user.id, device, now())
  pairingCodes.recordDevice(redeemed.id, session.device.id)
  return { status: 201, body: { user: userResponse(user), ...session } }
}

export function signOut(request: ApiRequest, { db, cookies }: AppContext): ApiResponse {
  const { sessionId, via } = signedIn(request)
  deleteSession(db, sessionId)
  return via === 'cookie' ? { status: 204, headers: { 'Set-Cookie': cookies.cleared } } : { status: 204 }
}
