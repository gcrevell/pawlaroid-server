import { Pill } from '@satellite-nebula/preact'
import { Icon } from '../components/icon.tsx'

export interface TimeLeftProps {
  secondsLeft: number | null
  expired: boolean
}

export function TimeLeft({ secondsLeft, expired }: TimeLeftProps) {
  if (expired) return <Pill tone="warning" icon={Icon.TimeLeft}>Expired</Pill>
  if (secondsLeft === null) return <span class="time-left-empty" aria-hidden="true" />
  const minutes = Math.floor(secondsLeft / 60)
  const seconds = String(secondsLeft % 60).padStart(2, '0')
  return <Pill tone={secondsLeft <= 30 ? 'warning' : 'accent'} icon={Icon.TimeLeft}>{`${minutes}:${seconds} left`}</Pill>
}
