import type { PairingStatus } from '../../sessions/pairing-codes.ts'

export interface PairingCodeResponse {
  id: string
  code: string
  expiresAt: string
}

export interface PairingCodeStatusResponse {
  status: PairingStatus
  device: { id: number; name: string } | null
}
