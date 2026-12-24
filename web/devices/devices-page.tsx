import { Button, Pill } from '@satellite-nebula/preact'
import { Plus } from 'lucide-preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { SettingsPage } from '../components/settings-page.tsx'
import { DeviceList } from './device-list.tsx'
import { NoDevices } from './no-devices.tsx'
import { PairDialog } from './pair-dialog.tsx'
import { PairingAddressPanel } from './pairing-address-panel.tsx'
import { useDevicesPage } from './use-devices-page.ts'

export function DevicesPage() {
  const { state, retry, reloadDevices } = useDevicesPage()
  const ready = state.status === 'ready'
  const [pairing, setPairing] = useState(false)
  const pairButton = useRef<HTMLButtonElement>(null)
  const noDevices = ready && state.devices.length === 0

  useEffect(() => {
    if (!noDevices && document.activeElement === document.body) pairButton.current?.focus()
  }, [noDevices])

  useEffect(() => {
    if (!ready || pairing) return
    window.addEventListener('focus', reloadDevices)
    return () => window.removeEventListener('focus', reloadDevices)
  }, [ready, pairing, reloadDevices])

  return (
    <SettingsPage state={state} retry={retry} loadingLabel="Loading your devices" failedTitle="Couldn't load your devices">
      {state.status === 'ready' && (
        <>
          <div class="devices-heading">
            <h2>Devices</h2>
            <Pill tone="accent">{state.devices.length}<span class="visually-hidden"> {state.devices.length === 1 ? 'device' : 'devices'}</span></Pill>
            {!noDevices && (
              <Button ref={pairButton} variant="primary" icon={Plus} disabled={state.address.problem !== null} onClick={() => setPairing(true)}>Pair a device</Button>
            )}
          </div>
          <PairingAddressPanel address={state.address} />
          {noDevices
            ? <NoDevices username={state.user.username} pairDisabled={state.address.problem !== null} onPair={() => setPairing(true)} />
            : <DeviceList devices={state.devices} now={state.loadedAt} />}
          <PairDialog open={pairing} address={state.address.origin} username={state.user.username} onClose={(signedIn) => { setPairing(false); if (signedIn) reloadDevices() }} />
        </>
      )}
    </SettingsPage>
  )
}
