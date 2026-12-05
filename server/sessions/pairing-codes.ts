import { createHash, randomUUID } from 'node:crypto'
import { newSetupCode, normalize } from '../accounts/setup-code.ts'

export type PairingStatus = 'pending' | 'used' | 'expired'

export interface PairingCodes {
  create: (userId: number) => { id: string; code: string; expiresAt: number }
  redeem: (code: string) => { userId: number; id: string } | undefined
  recordDevice: (id: string, deviceId: number) => void
  status: (userId: number, id: string) => { status: PairingStatus; deviceId: number | null }
}

interface Entry {
  id: string
  userId: number
  expiresAt: number
  used: boolean
  deviceId: number | null
}

const lifetimeMs = 3 * 60 * 1000

function hashOf(code: string): string {
  return createHash('sha256').update(normalize(code)).digest('hex')
}

export function createPairingCodes(now: () => number): PairingCodes {
  const entries = new Map<string, Entry>()
  const latestByUser = new Map<number, string>()

  function sweep(at: number): void {
    for (const [hash, entry] of entries) {
      if (at < entry.expiresAt) continue
      entries.delete(hash)
      if (latestByUser.get(entry.userId) === hash) latestByUser.delete(entry.userId)
    }
  }

  return {
    create(userId) {
      const at = now()
      sweep(at)
      const previous = latestByUser.get(userId)
      if (previous !== undefined) entries.delete(previous)

      const code = newSetupCode()
      const hash = hashOf(code)
      const entry: Entry = { id: randomUUID(), userId, expiresAt: at + lifetimeMs, used: false, deviceId: null }
      entries.set(hash, entry)
      latestByUser.set(userId, hash)
      return { id: entry.id, code, expiresAt: entry.expiresAt }
    },

    redeem(code) {
      sweep(now())
      const entry = entries.get(hashOf(code))
      if (entry === undefined || entry.used) return undefined
      entry.used = true
      return { userId: entry.userId, id: entry.id }
    },

    recordDevice(id, deviceId) {
      sweep(now())
      for (const entry of entries.values()) {
        if (entry.id === id && entry.used) entry.deviceId = deviceId
      }
    },

    status(userId, id) {
      sweep(now())
      const hash = latestByUser.get(userId)
      const entry = hash === undefined ? undefined : entries.get(hash)
      if (entry === undefined || entry.id !== id) return { status: 'expired', deviceId: null }
      return entry.used ? { status: 'used', deviceId: entry.deviceId } : { status: 'pending', deviceId: null }
    },
  }
}
