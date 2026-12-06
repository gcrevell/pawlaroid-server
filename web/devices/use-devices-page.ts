import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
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
  reloadDevices: () => void
} {
  const [state, setState] = useState<DevicesPageState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reloading = useRef<AbortController | undefined>(undefined)
  const canRetry = state.status === 'failed'
  const ready = state.status === 'ready'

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

  useEffect(() => () => reloading.current?.abort(), [])

  const retry = useCallback(() => {
    if (!canRetry) return
    setState({ status: 'loading' })
    setAttempt((count) => count + 1)
  }, [canRetry])

  const reloadDevices = useCallback(() => {
    if (!ready) return
    reloading.current?.abort()
    const controller = new AbortController()
    reloading.current = controller
    getDevices(controller.signal).then(
      (devices) => {
        if (controller.signal.aborted) return
        setState((current) => current.status === 'ready' ? { ...current, devices, loadedAt: new Date() } : current)
      },
      () => {}, // a failed reload keeps the list, and the next one tries again
    )
  }, [ready])

  return { state, retry, reloadDevices }
}
