import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { Button } from '../components/button.tsx'
import { Icon } from '../components/icon.tsx'
import { Sheet } from '../components/sheet.tsx'
import { AppStoreBadge } from './app-store-badge.tsx'
import { ManualPairing } from './manual-pairing.tsx'
import { QrTile } from './qr-tile.tsx'
import { TimeLeft } from './time-left.tsx'
import { usePairing } from './use-pairing.ts'

export interface PairDialogProps {
  open: boolean
  address: string // the pairing address's origin
  username: string
  onClose: (signedIn: boolean) => void // true reloads the list
}

export function PairDialog({ open, address, username, onClose }: PairDialogProps) {
  const { state, secondsLeft, makeCode, reset } = usePairing()
  const tile = useRef<HTMLDivElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  const started = state.step !== 'start'
  const making = state.step === 'making'
  const failed = state.step === 'failed'
  const expired = state.step === 'expired'
  const signedIn = state.step === 'signed-in'
  const showsCode = making || state.step === 'live' || expired
  const showsDone = started && !failed && !expired

  useEffect(() => {
    // Chrome leaves focus on a button that has just turned off until its next frame, so Copy code counts as lost too.
    // Signed in keeps the tile until CSS hides it, which drops focus without a word, so focus on it counts as lost then.
    const lost = document.activeElement === document.body || document.activeElement?.matches(':disabled') || (signedIn && document.activeElement === tile.current)
    if (making || ((failed || expired) && lost)) tile.current?.focus()
    else if (signedIn && lost) done.current?.focus()
  }, [making, failed, expired, signedIn])

  const close = () => {
    reset()
    onClose(signedIn)
  }

  return (
    <Sheet
      open={open}
      title="Pair a device"
      onClose={close}
      footer={showsDone ? <Button ref={done} variant="primary" data-held={making ? '' : undefined} onClick={close}>Done</Button> : undefined}
    >
      <ol class="steps" role="list">
        <Step state="done" title="Install Pawlaroid on the iPhone or iPad" note="Without it, the Camera app shows “No usable data found” and nothing to tap.">
          <AppStoreBadge />
        </Step>
        <Step state={signedIn ? 'done' : 'current'} mark="2" title="Scan a pairing code">
          {state.step === 'start' && <Button variant="primary" icon={Icon.QrCode} onClick={makeCode}>Show QR code</Button>}
          <QrTile state={state} address={address} secondsLeft={secondsLeft} tileRef={tile} onTryAgain={makeCode} onNewCode={makeCode} />
          {showsCode && (
            <>
              <div class="time-left"><TimeLeft secondsLeft={secondsLeft} expired={expired} /></div>
              <ManualPairing address={address} code={'code' in state ? state.code.code : null} expired={expired} />
            </>
          )}
        </Step>
        <Step state={signedIn ? 'current' : 'upcoming'} mark="3" title={`In the app, confirm “Back up to ${address} as ${username}?”`} note="Nothing uploads until you do." />
      </ol>
    </Sheet>
  )
}

interface StepProps {
  state: 'done' | 'current' | 'upcoming'
  mark?: string
  title: string
  note?: string
  children?: ComponentChildren
}

function Step({ state, mark, title, note, children }: StepProps) {
  return (
    <li class={`step step--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
      <span class="step-mark" aria-hidden="true">{state === 'done' ? <Icon.Check /> : mark}</span>
      <div class="step-body">
        <p class="step-title">{title}</p>
        {note !== undefined && <p class="step-note">{note}</p>}
        {children}
        {state === 'done' && <span class="visually-hidden">Done</span>}
      </div>
    </li>
  )
}
