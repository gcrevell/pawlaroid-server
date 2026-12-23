import type { DatabaseSync } from 'node:sqlite'
import type { PairingCodes } from '../sessions/pairing-codes.ts'
import type { SessionCookies } from '../sessions/session-cookie.ts'
import type { SignInLimiter } from '../sessions/sign-in-limiter.ts'
import type { Settings } from '../settings/settings.ts'

export interface AppContext {
  db: DatabaseSync
  photosDir: string
  setupCode: string | undefined
  now: () => number
  freeBytes: (dir: string) => Promise<number>
  settings: Settings
  cookies: SessionCookies
  signInLimiter: SignInLimiter
  pairingCodes: PairingCodes
}
