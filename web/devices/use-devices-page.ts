import { useCallback, useEffect, useState } from 'preact/hooks'
import { getDevices, getInfo, getMe } from '../api/client.ts'
import type { Device, User } from '../api/types.ts'
import { pairingAddress, type PairingAddress } from './address.ts'

export type DevicesPageState =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | { status: 'ready'; user: User; address: PairingAddress; devices: Device[]; loadedAt: Date }

export function useDevicesPage(): {
  state: DevicesPageState
  retry: () => void
} {
  const [state, setState] = useState<DevicesPageState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const canRetry = state.status === 'failed'

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void Promise.all([getMe(signal), getInfo(signal), getDevices(signal)])
      .then(([user, info, devices]): DevicesPageState => ({
        status: 'ready',
        user,
        address: pairingAddress(location.origin, info.publicUrl),
        devices,
        loadedAt: new Date(),
      }))
      .catch((err: unknown): DevicesPageState => ({ status: 'failed', error: err instanceof Error ? err.message : String(err) }))
      .then((next) => {
        if (signal.aborted) return
        setState(next)
        controller.abort() // stops the calls still out after one has failed
      })
    return () => controller.abort()
  }, [attempt])

  const retry = useCallback(() => {
    if (!canRetry) return
    setState({ status: 'loading' })
    setAttempt((count) => count + 1)
  }, [canRetry])

  return { state, retry }
}
