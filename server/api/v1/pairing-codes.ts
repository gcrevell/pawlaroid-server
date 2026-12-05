import { signedIn, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import type { PairingCodeResponse } from './pairing-code-response.ts'

export function createPairingCode(request: ApiRequest, { pairingCodes }: AppContext): ApiResponse & { body: PairingCodeResponse } {
  const { id, code, expiresAt } = pairingCodes.create(signedIn(request).user.id)
  return { status: 201, body: { id, code, expiresAt: new Date(expiresAt).toISOString() } }
}
