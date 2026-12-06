import type { ComponentChildren, ComponentType } from 'preact'
import type { IconProps } from './icon.tsx'

export interface PillProps {
  tone?: 'neutral' | 'accent' | 'success' | 'warning'
  icon?: ComponentType<IconProps>
  children: ComponentChildren
}

export function Pill({ tone = 'neutral', icon: Glyph, children }: PillProps) {
  return (
    <span class={`pill pill--${tone}`}>
      {Glyph !== undefined && <Glyph class="pill-icon" />}
      {children}
    </span>
  )
}
