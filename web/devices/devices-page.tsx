import { useRef } from 'preact/hooks'
import { Alert } from '../components/alert.tsx'
import { Button } from '../components/button.tsx'
import { Spinner } from '../components/spinner.tsx'
import { PairingAddressPanel } from './pairing-address-panel.tsx'
import { useDevicesPage } from './use-devices-page.ts'

export function DevicesPage() {
  const { state, retry } = useDevicesPage()
  const title = useRef<HTMLHeadingElement>(null)

  function tryAgain() {
    retry()
    title.current?.focus()
  }

  return (
    <main class="devices-page">
      <h1 ref={title} tabIndex={-1}>Devices</h1>
      <div class="devices-status" aria-live="polite">
        {state.status === 'loading' && <div class="devices-loading"><Spinner label="Loading your devices" size="large" /></div>}
        {state.status === 'failed' && <Alert variant="error" announce={false} title="Couldn't load your devices" message={state.error} />}
      </div>
      {state.status === 'ready' && <PairingAddressPanel address={state.address} />}
      {state.status === 'failed' && <div class="devices-load-failed"><Button variant="secondary" onClick={tryAgain}>Try again</Button></div>}
    </main>
  )
}
