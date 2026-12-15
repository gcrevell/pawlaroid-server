import { Button } from '@satellite-nebula/preact'
import { Plus, TabletSmartphone } from 'lucide-preact'

export interface NoDevicesProps {
  username: string
  onPair: () => void
  pairDisabled: boolean
}

export function NoDevices({ username, onPair, pairDisabled }: NoDevicesProps) {
  return (
    <section class="no-devices" aria-labelledby="no-devices-title">
      <span class="no-devices-tile" aria-hidden="true"><TabletSmartphone /></span>
      <h2 id="no-devices-title">No devices yet</h2>
      <p>A device is an iPhone or iPad with the Pawlaroid app, backing up its photos to this server as {username}. Pair one by scanning a code with its camera.</p>
      <Button variant="primary" icon={Plus} disabled={pairDisabled} onClick={onPair}>Pair a device</Button>
    </section>
  )
}
