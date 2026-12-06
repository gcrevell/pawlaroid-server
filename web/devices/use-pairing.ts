import { useCallback, useEffect, useReducer, useRef } from 'preact/hooks'
import { createPairingCode, getPairingCode } from '../api/client.ts'
import type { PairingCodeStatus } from '../api/types.ts'
import { pairingReducer, startState } from './pairing-state.ts'
import type { PairingState } from './pairing-state.ts'
import { useCountdown } from './use-countdown.ts'
import { usePolling } from './use-polling.ts'

const checkEveryMs = 2000

export function usePairing(): {
  state: PairingState
  secondsLeft: number | null
  makeCode: () => void
  reset: () => void
} {
  const [state, dispatch] = useReducer(pairingReducer, startState)
  const making = useRef<AbortController | undefined>(undefined)
  const live = state.step === 'live' ? state : null
  const canMakeCode = state.step === 'start' || state.step === 'failed' || state.step === 'expired'
  const secondsLeft = useCountdown(live?.deadline ?? null)
  const atZero = secondsLeft === 0

  usePolling(async (signal) => {
    if (!live) return
    const status = await getPairingCode(live.code.id, signal)
    if (!signal.aborted) dispatch({ type: 'checked', id: live.code.id, status })
  }, checkEveryMs, live !== null)

  useEffect(() => {
    if (!live || !atZero) return
    const controller = new AbortController()
    const answer = (status: PairingCodeStatus | null) => {
      if (!controller.signal.aborted) dispatch({ type: 'checked-at-zero', id: live.code.id, status })
    }
    getPairingCode(live.code.id, controller.signal).then(answer, () => answer(null))
    return () => controller.abort()
  }, [live, atZero])

  useEffect(() => () => making.current?.abort(), [])

  const makeCode = useCallback(() => {
    if (!canMakeCode) return
    making.current?.abort()
    const controller = new AbortController()
    making.current = controller
    dispatch({ type: 'make-code' })
    createPairingCode(controller.signal).then(
      ({ code, deadline }) => {
        if (!controller.signal.aborted) dispatch({ type: 'code-made', code, deadline })
      },
      (err: unknown) => {
        if (!controller.signal.aborted) dispatch({ type: 'code-failed', error: err instanceof Error ? err.message : String(err) })
      },
    )
  }, [canMakeCode])

  const reset = useCallback(() => {
    making.current?.abort()
    dispatch({ type: 'close' })
  }, [])

  return { state, secondsLeft: live ? secondsLeft : null, makeCode, reset }
}
