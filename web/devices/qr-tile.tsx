import type { Ref } from 'preact'
import { useRef } from 'preact/hooks'
import { Button } from '../components/button.tsx'
import { Icon } from '../components/icon.tsx'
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
const failedTitle = "Couldn't make a code"

// The text changes only when a state does, or at 1 minute and 30 seconds, so it is read out then and not every second.
function useAnnouncement(state: PairingState, secondsLeft: number | null): string {
  const said = useRef<{ codeId: string, text: string } | null>(null)
  if (state.step === 'making') return 'Making a code'
  if (state.step === 'failed') return `${failedTitle}. ${state.error}`
  if (state.step === 'expired') return 'Code expired'
  if (state.step === 'signed-in') return 'Signed in'
  if (state.step !== 'live') return ''
  if (said.current?.codeId !== state.code.id) said.current = { codeId: state.code.id, text: 'Code ready' }
  if (secondsLeft === null) return said.current.text
  if (secondsLeft <= lastWarnAtSeconds) said.current.text = '30 seconds left'
  else if (secondsLeft <= warnAtSeconds) said.current.text = '1 minute left'
  else if (said.current.text === 'Code ready') said.current.text = `Code ready, ${Math.ceil(secondsLeft / 60)} minutes left`
  return said.current.text
}

// The live region is always in the page, empty before a code is made, so screen readers read "Making a code" when it arrives.
// The failed tile's words are in it too, hidden from screen readers so they aren't read twice, and Try again is not.
// The Signed in tile keeps the last live QR, in the same place in the tile so it is the same <svg>, for CSS to animate out.
export function QrTile({ state, address, secondsLeft, tileRef, onTryAgain, onNewCode }: QrTileProps) {
  const announcement = useAnnouncement(state, secondsLeft)
  const liveLink = useRef<string | null>(null)
  if (state.step === 'live') liveLink.current = pairLink(address, state.code.code)
  const signedInLink = state.step === 'signed-in' ? liveLink.current : null
  const signedIn = signedInLink !== null
  const white = state.step === 'live' || signedIn
  return (
    <>
      <div class="visually-hidden" role="status" aria-live="polite">{announcement}</div>
      {(white || state.step === 'making' || state.step === 'failed' || state.step === 'expired') && (
        <div ref={tileRef} class={`qr-tile${white ? '' : ' qr-tile--sunken'}${signedIn ? ' qr-tile--signed-in' : ''}`} tabindex={-1} inert={signedIn}>
          {signedIn ? <QrCode text={signedInLink} signedIn /> : state.step === 'live' && <QrCode text={pairLink(address, state.code.code)} label="QR code to pair the Pawlaroid app" />}
          {state.step === 'making' && <div class="qr-making" aria-hidden="true"><Spinner label="Making a code…" size="large" /></div>}
          {state.step === 'failed' && (
            <div class="qr-status">
              <Icon.AlertWarning class="qr-status-icon" />
              <p class="qr-status-title" aria-hidden="true">{failedTitle}</p>
              <p aria-hidden="true">{state.error}</p>
              <Button variant="primary" icon={Icon.Refresh} onClick={onTryAgain}>Try again</Button>
            </div>
          )}
          {state.step === 'expired' && (
            <>
              <QrCode text={pairLink(address, state.code.code)} crumbled />
              <div class="qr-status">
                <p>Codes last 3 minutes.</p>
                <Button variant="primary" icon={Icon.Refresh} onClick={onNewCode}>New code</Button>
              </div>
            </>
          )}
          {signedIn && <Icon.Check class="qr-tick" />}
        </div>
      )}
    </>
  )
}
