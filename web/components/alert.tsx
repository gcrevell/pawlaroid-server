import type { VNode } from 'preact'
import { Icon } from './icon.tsx'

export type AlertVariant = 'error' | 'warning' | 'info' | 'success'

const icons = {
  error: Icon.AlertError,
  warning: Icon.AlertWarning,
  info: Icon.AlertInfo,
  success: Icon.AlertSuccess,
}

export interface AlertProps {
  message: VNode | string | null
  variant: AlertVariant
  title?: string
  announce?: boolean
}

export function Alert({ message, variant, title, announce = true }: AlertProps) {
  const Glyph = icons[variant]
  return (
    <div class={`alert alert--${variant}`} role={variant === 'error' && announce ? 'alert' : undefined} hidden={message === null}>
      <Glyph class="alert-icon" />
      <div class="alert-body">
        {title !== undefined && <strong class="alert-title">{title}</strong>}
        <span>{message}</span>
      </div>
    </div>
  )
}
