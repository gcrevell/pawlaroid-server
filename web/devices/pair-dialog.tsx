import type { ComponentChildren } from 'preact'
import { Button } from '../components/button.tsx'
import { Icon } from '../components/icon.tsx'
import { Sheet } from '../components/sheet.tsx'
import { AppStoreBadge } from './app-store-badge.tsx'

export interface PairDialogProps {
  open: boolean
  address: string // the pairing address's origin
  username: string
  onClose: (signedIn: boolean) => void // true reloads the list
}

export function PairDialog({ open, address, username, onClose }: PairDialogProps) {
  return (
    <Sheet open={open} title="Pair a device" onClose={() => onClose(false)}>
      <ol class="steps" role="list">
        <Step state="done" title="Install Pupload on the iPhone or iPad" note="Without it, the Camera app shows “No usable data found” and nothing to tap.">
          <AppStoreBadge />
        </Step>
        <Step state="current" mark="2" title="Scan a pairing code">
          <Button variant="primary"><Icon.QrCode />Show QR code</Button>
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
