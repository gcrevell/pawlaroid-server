import { useRef } from 'preact/hooks'
import { Spinner } from '../components/spinner.tsx'
import { pairLink } from './pair-link.ts'
import type { PairingState } from './pairing-state.ts'
import { QrCode } from './qr-code.tsx'

export interface QrTileProps {
  state: PairingState
  address: string // the pairing address's origin
  secondsLeft: number | null
  onTryAgain: () => void
  onNewCode: () => void
}

const warnAtSeconds = 60
const lastWarnAtSeconds = 30

function plural(count: number, unit: string) {
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

// The text changes only when a state does, or at 1 minute and 30 seconds, so it is read out then and not every second.
function useAnnouncement(state: PairingState, secondsLeft: number | null): string {
  const lifetime = useRef<{ codeId: string, minutes: number } | null>(null)
  if (state.step === 'making') return 'Making a code'
  if (state.step !== 'live') return ''
  if (secondsLeft !== null && lifetime.current?.codeId !== state.code.id) {
    lifetime.current = { codeId: state.code.id, minutes: Math.max(1, Math.ceil(secondsLeft / 60)) }
  }
  if (secondsLeft !== null && secondsLeft <= lastWarnAtSeconds) return '30 seconds left'
  if (secondsLeft !== null && secondsLeft <= warnAtSeconds) return '1 minute left'
  return lifetime.current ? `Code ready, ${plural(lifetime.current.minutes, 'minute')} left` : 'Code ready'
}

// Draws nothing for the start, failed, expired and signed-in steps until #103 to #105 add them.
export function QrTile({ state, address, secondsLeft }: QrTileProps) {
  const announcement = useAnnouncement(state, secondsLeft)
  if (state.step !== 'making' && state.step !== 'live') return null
  return (
    <div class={state.step === 'live' ? 'qr-tile' : 'qr-tile qr-tile--sunken'} tabindex={-1}>
      <div class="visually-hidden" role="status" aria-live="polite">{announcement}</div>
      {state.step === 'live'
        ? <QrCode text={pairLink(address, state.code.code)} label="QR code to pair the Pupload app" />
        : <div class="qr-making" aria-hidden="true"><Spinner label="Making a code…" size="large" /></div>}
    </div>
  )
}
