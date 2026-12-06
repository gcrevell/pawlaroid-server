import type { PairingCode, PairingCodeStatus } from '../api/types.ts'

export type PairingState =
  | { step: 'start' }
  | { step: 'making' }
  | { step: 'failed'; error: string }
  | { step: 'live'; code: PairingCode; deadline: number }
  | { step: 'expired'; code: PairingCode }
  | { step: 'signed-in'; device: { id: number; name: string } | null }

export type PairingAction =
  | { type: 'make-code' }
  | { type: 'code-made'; code: PairingCode; deadline: number }
  | { type: 'code-failed'; error: string }
  | { type: 'checked'; id: string; status: PairingCodeStatus }
  | { type: 'checked-at-zero'; id: string; status: PairingCodeStatus | null }
  | { type: 'close' }

export const startState: PairingState = { step: 'start' }

export function pairingReducer(state: PairingState, action: PairingAction): PairingState {
  switch (action.type) {
    case 'make-code':
      return state.step === 'start' || state.step === 'failed' || state.step === 'expired' ? { step: 'making' } : state
    case 'code-made':
      return state.step === 'making' ? { step: 'live', code: action.code, deadline: action.deadline } : state
    case 'code-failed':
      return state.step === 'making' ? { step: 'failed', error: action.error } : state
    case 'checked':
      if (state.step !== 'live' || state.code.id !== action.id) return state
      if (action.status.status === 'used') return { step: 'signed-in', device: action.status.device }
      return action.status.status === 'expired' ? { step: 'expired', code: state.code } : state
    case 'checked-at-zero':
      if (state.step !== 'live' || state.code.id !== action.id) return state
      if (action.status?.status === 'used') return { step: 'signed-in', device: action.status.device }
      return { step: 'expired', code: state.code }
    case 'close':
      return startState
  }
}
