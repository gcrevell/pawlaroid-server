import { useCallback, useEffect, useRef } from 'preact/hooks'
import { getDevices, getInfo, getMe } from '../api/client.ts'
import type { Device, User } from '../api/types.ts'
import { useLoad, type LoadState } from '../components/use-load.ts'
import { pairingAddress, type PairingAddress } from './address.ts'

interface DevicesPageData {
  user: User
  address: PairingAddress
  devices: Device[]
  loadedAt: Date
}

export type DevicesPageState = LoadState<DevicesPageData>

export function useDevicesPage(): {
  state: DevicesPageState
  retry: () => void
  reloadDevices: () => void
} {
  const { state, setState, retry } = useLoad(loadDevicesPage)
  const reloading = useRef<AbortController | undefined>(undefined)
  const ready = state.status === 'ready'

  useEffect(() => () => reloading.current?.abort(), [])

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
  }, [ready, setState])

  return { state, retry, reloadDevices }
}

async function loadDevicesPage(signal: AbortSignal): Promise<DevicesPageData> {
  const [user, info, devices] = await Promise.all([getMe(signal), getInfo(signal), getDevices(signal)])
  return { user, address: pairingAddress(location.origin, info.publicUrl), devices, loadedAt: new Date() }
}
