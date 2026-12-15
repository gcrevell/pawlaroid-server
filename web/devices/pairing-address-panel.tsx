import { Pill } from '@satellite-nebula/preact'
import type { VNode } from 'preact'
import { Alert } from '../components/alert.tsx'
import { Icon } from '../components/icon.tsx'
import type { PairingAddress } from './address.ts'

export interface PairingAddressPanelProps {
  address: PairingAddress
}

type Problem = NonNullable<PairingAddress['problem']>

const titles: Record<Problem, string> = {
  localhost: 'Phones can’t reach localhost',
  'plain-http': 'The app needs https for this address',
}

const messages: Record<PairingAddress['from'], Record<Problem, (origin: string) => VNode>> = {
  page: {
    localhost: (origin) => (
      <>
        You opened Pawlaroid at <code>{origin}</code>, and to a phone, localhost is the phone itself. Open Pawlaroid at the Pi’s address instead,
        like <code>http://192.168.1.20:7875</code>, or set <code>publicUrl</code> in <code>settings.json</code>.
      </>
    ),
    'plain-http': (origin) => (
      <>
        You opened Pawlaroid at <code>{origin}</code>, and the app only uses plain http on a local network. Open Pawlaroid at the Pi’s local IP address instead,
        like <code>http://192.168.1.20:7875</code>, or set <code>publicUrl</code> in <code>settings.json</code> to an https address.
      </>
    ),
  },
  publicUrl: {
    localhost: (origin) => (
      <>
        Your <code>publicUrl</code> is <code>{origin}</code>, and to a phone, localhost is the phone itself. Change <code>publicUrl</code> in <code>settings.json</code> to
        an address a phone can reach, like <code>http://192.168.1.20:7875</code> or <code>https://pawlaroid.example.com</code>.
      </>
    ),
    'plain-http': (origin) => (
      <>
        Your <code>publicUrl</code> is <code>{origin}</code>, and the app only uses plain http on a local network. Change <code>publicUrl</code> in <code>settings.json</code> to
        an https address, like <code>https://pawlaroid.example.com</code>, or to the Pi’s local IP address, like <code>http://192.168.1.20:7875</code>.
      </>
    ),
  },
}

export function PairingAddressPanel({ address: { origin, from, problem } }: PairingAddressPanelProps) {
  if (problem !== null) {
    return <Alert variant="warning" title={titles[problem]} message={messages[from][problem](origin)} />
  }
  return (
    <section class="pairing-address" aria-labelledby="pairing-address-label">
      <h2 class="pairing-address-label" id="pairing-address-label">Pairing address</h2>
      <code class="pairing-address-value">{origin}</code>
      <Pill tone="success" icon={Icon.Check}>The app accepts it</Pill>
      {from === 'page' && <p class="pairing-address-note">From this page’s address. A phone needs to be on the same network to reach it.</p>}
    </section>
  )
}
