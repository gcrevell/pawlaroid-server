import { signedIn, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import type { PairingCodeResponse, PairingCodeStatusResponse } from './pairing-code-response.ts'

export function createPairingCode(request: ApiRequest, { pairingCodes }: AppContext): ApiResponse & { body: PairingCodeResponse } {
  const { id, code, expiresAt } = pairingCodes.create(signedIn(request).user.id)
  return { status: 201, body: { id, code, expiresAt: new Date(expiresAt).toISOString() } }
}

export function pairingCodeStatus(request: ApiRequest, { db, pairingCodes }: AppContext): ApiResponse & { body: PairingCodeStatusResponse } {
  const { user } = signedIn(request)
  const { status, deviceId } = pairingCodes.status(user.id, request.params.id)
  const device = deviceId === null ? undefined : db.prepare('SELECT id, name FROM devices WHERE id = ? AND user_id = ?').get(deviceId, user.id) as { id: number; name: string } | undefined
  return { body: { status, device: device ?? null } }
}
