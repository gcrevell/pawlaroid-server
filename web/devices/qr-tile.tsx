import type { Ref } from 'preact'
import { useRef } from 'preact/hooks'
import { Spinner } from '../components/spinner.tsx'
import { pairLink } from './pair-link.ts'
import type { PairingState } from './pairing-state.ts'
import { QrCode } from './qr-code.tsx'

export interface QrTileProps {
  state: PairingState
  address: string // the pairing address's origin
  secondsLeft: number | null
  tileRef?: Ref<HTMLDivElement>
  onTryAgain: () => void
  onNewCode: () => void
}

const warnAtSeconds = 60
const lastWarnAtSeconds = 30

// The text changes only when a state does, or at 1 minute and 30 seconds, so it is read out then and not every second.
function useAnnouncement(state: PairingState, secondsLeft: number | null): string {
  const said = useRef<{ codeId: string, text: string } | null>(null)
  if (state.step === 'making') return 'Making a code'
  if (state.step !== 'live') return ''
  if (said.current?.codeId !== state.code.id) said.current = { codeId: state.code.id, text: 'Code ready' }
  if (secondsLeft === null) return said.current.text
  if (secondsLeft <= lastWarnAtSeconds) said.current.text = '30 seconds left'
  else if (secondsLeft <= warnAtSeconds) said.current.text = '1 minute left'
  else if (said.current.text === 'Code ready') said.current.text = `Code ready, ${Math.ceil(secondsLeft / 60)} minutes left`
  return said.current.text
}

// The live region is always in the page, empty before a code is made, so screen readers read "Making a code" when it arrives.
// Other than that, it draws nothing for the start, failed, expired and signed-in steps until #103 to #105 add them.
export function QrTile({ state, address, secondsLeft, tileRef }: QrTileProps) {
  const announcement = useAnnouncement(state, secondsLeft)
  return (
    <>
      <div class="visually-hidden" role="status" aria-live="polite">{announcement}</div>
      {(state.step === 'making' || state.step === 'live') && (
        <div ref={tileRef} class={state.step === 'live' ? 'qr-tile' : 'qr-tile qr-tile--sunken'} tabindex={-1}>
          {state.step === 'live'
            ? <QrCode text={pairLink(address, state.code.code)} label="QR code to pair the Pupload app" />
            : <div class="qr-making" aria-hidden="true"><Spinner label="Making a code…" size="large" /></div>}
        </div>
      )}
    </>
  )
}
