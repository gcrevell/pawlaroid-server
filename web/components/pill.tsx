import type { ComponentChildren } from 'preact'
import { Icon, type IconName } from './icon.tsx'

export interface PillProps {
  tone?: 'neutral' | 'accent' | 'success' | 'warning'
  icon?: IconName
  children: ComponentChildren
}

export function Pill({ tone = 'neutral', icon, children }: PillProps) {
  return (
    <span class={`pill pill--${tone}`}>
      {icon !== undefined && <Icon name={icon} class="pill-icon" />}
      {children}
    </span>
  )
}
