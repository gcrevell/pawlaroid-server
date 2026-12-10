import { createElement, type AnchorHTMLAttributes, type ButtonHTMLAttributes } from 'preact'

export const buttonColorTokens = {
  'accent': '--accent-primary',
  'accent-secondary': '--accent-secondary',
  'success': '--state-success',
  'warning': '--state-warning',
  'error': '--state-error',
  'info': '--state-info',
  'neutral': '--text-secondary',
}

export type ButtonColor = keyof typeof buttonColorTokens | `#${string}`

type ButtonStyle = {
  variant: 'primary' | 'secondary' | 'tertiary'
  /** A theme color by name follows light and dark mode; a hex value is the same in both. Without it, the button is purple. */
  color?: ButtonColor
  block?: boolean
}
type ButtonProps = ButtonStyle & (
  | ({ as?: 'button' } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'>)
  | ({ as?: 'a' } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'color'>)
)

export function Button({ variant, color, block = false, as, style, ...props }: ButtonProps) {
  const classes = ['button', `button--${variant}`, color === 'neutral' && 'button--neutral', block && 'button--block'].filter(Boolean).join(' ')
  const fill = color === undefined ? undefined : color.startsWith('#') ? color : `var(${buttonColorTokens[color as keyof typeof buttonColorTokens]})`
  return createElement(as ?? ('href' in props ? 'a' : 'button'), { class: classes, style: withColor(style, fill), ...props })
}

function withColor(style: ButtonProps['style'], color: string | undefined) {
  if (color === undefined) return style
  if (typeof style === 'string') return `--button-color: ${color}; ${style}`
  return { '--button-color': color, ...style }
}
