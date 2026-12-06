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
  const started = state.step !== 'start'
  const making = state.step === 'making'
  const failed = state.step === 'failed'

  useEffect(() => {
    if (making || (failed && document.activeElement === document.body)) tile.current?.focus()
  }, [making, failed])

  const close = (signedIn: boolean) => {
    reset()
    onClose(signedIn)
  }

  return (
    <Sheet
      open={open}
      title="Pair a device"
      onClose={() => close(false)}
      footer={started && state.step !== 'failed' ? <Button variant="primary" data-held={making ? '' : undefined} onClick={() => close(false)}>Done</Button> : undefined}
    >
      <ol class="steps" role="list">
        <Step state="done" title="Install Pupload on the iPhone or iPad" note="Without it, the Camera app shows “No usable data found” and nothing to tap.">
          <AppStoreBadge />
        </Step>
        <Step state="current" mark="2" title="Scan a pairing code">
          {state.step === 'start' && <Button variant="primary" onClick={makeCode}><Icon.QrCode />Show QR code</Button>}
          <QrTile state={state} address={address} secondsLeft={secondsLeft} tileRef={tile} onTryAgain={makeCode} onNewCode={makeCode} />
          {(state.step === 'making' || state.step === 'live') && <div class="time-left"><TimeLeft secondsLeft={secondsLeft} expired={false} /></div>}
          {(state.step === 'making' || state.step === 'live') && <ManualPairing address={address} code={state.step === 'live' ? state.code.code : null} />}
        </Step>
        <Step state="upcoming" mark="3" title={`In the app, confirm “Back up to ${address} as ${username}?”`} note="Nothing uploads until you do." />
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
