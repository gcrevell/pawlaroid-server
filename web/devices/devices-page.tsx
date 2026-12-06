import { useEffect, useRef } from 'preact/hooks'
import { Alert } from '../components/alert.tsx'
import { Button } from '../components/button.tsx'
import { Pill } from '../components/pill.tsx'
import { Spinner } from '../components/spinner.tsx'
import { DeviceList } from './device-list.tsx'
import { PairingAddressPanel } from './pairing-address-panel.tsx'
import { useDevicesPage } from './use-devices-page.ts'

export function DevicesPage() {
  const { state, retry, reloadDevices } = useDevicesPage()
  const title = useRef<HTMLHeadingElement>(null)
  const ready = state.status === 'ready'

  useEffect(() => {
    if (!ready) return
    window.addEventListener('focus', reloadDevices)
    return () => window.removeEventListener('focus', reloadDevices)
  }, [ready, reloadDevices])

  function tryAgain() {
    retry()
    title.current?.focus()
  }

  return (
    <main class="devices-page">
      <div class="devices-heading">
        <h1 ref={title} tabIndex={-1}>Devices</h1>
        {state.status === 'ready' && (
          <Pill tone="accent">{state.devices.length}<span class="visually-hidden"> {state.devices.length === 1 ? 'device' : 'devices'}</span></Pill>
        )}
      </div>
      <div class="devices-status" aria-live="polite">
        {state.status === 'loading' && <div class="devices-loading"><Spinner label="Loading your devices" size="large" /></div>}
        {state.status === 'failed' && <Alert variant="error" announce={false} title="Couldn't load your devices" message={state.error} />}
      </div>
      {state.status === 'ready' && <PairingAddressPanel address={state.address} />}
      {state.status === 'ready' && <DeviceList devices={state.devices} now={state.loadedAt} />}
      {state.status === 'failed' && <div class="devices-load-failed"><Button variant="secondary" onClick={tryAgain}>Try again</Button></div>}
    </main>
  )
}
