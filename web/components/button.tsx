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
  /** A theme color by name follows light and dark mode; a hex value is the same in both. Without it, or with `accent`, the button is purple. */
  color?: ButtonColor
  block?: boolean
}
type ButtonProps = ButtonStyle & (
  | ({ as?: 'button' } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'>)
  | ({ as?: 'a' } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'color'>)
)

export function Button({ variant, color, block = false, as, style, ...props }: ButtonProps) {
  const classes = ['button', `button--${variant}`, color === 'neutral' && 'button--neutral', block && 'button--block'].filter(Boolean).join(' ')
  const tag = as ?? ('href' in props ? 'a' : 'button')
  return createElement(tag, { class: classes, style: withColor(style, color), ...props, ...(tag === 'button' && { type: props.type ?? 'button' }) })
}

function withColor(style: ButtonProps['style'], name: ButtonColor | undefined) {
  if (name === undefined || name === 'accent') return style
  const color = name.startsWith('#') ? name : `var(${buttonColorTokens[name as keyof typeof buttonColorTokens]})`
  if (typeof style === 'string') return `--button-color: ${color}; ${style}`
  return { '--button-color': color, ...style }
}
