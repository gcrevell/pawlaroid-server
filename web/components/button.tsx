import { createElement, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ComponentChildren, type ComponentType } from 'preact'
import type { IconProps } from './icon.tsx'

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
type ButtonContent =
  | { icon?: ComponentType<IconProps>; children: ComponentChildren }
  | { icon: ComponentType<IconProps>; children?: undefined; 'aria-label': string }
type ButtonProps = ButtonStyle & ButtonContent & (
  | ({ as?: 'button' } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color' | 'children'>)
  | ({ as?: 'a' } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'color' | 'children'>)
)

export function Button({ variant, color, block = false, icon, as, style, children, ...props }: ButtonProps) {
  const iconOnly = icon !== undefined && children === undefined
  const classes = ['button', `button--${variant}`, color === 'neutral' && 'button--neutral', iconOnly && 'button--icon', block && 'button--block'].filter(Boolean).join(' ')
  const tag = as ?? ('href' in props ? 'a' : 'button')
  return createElement(tag, { class: classes, style: withColor(style, color), ...props, ...(tag === 'button' && { type: props.type ?? 'button' }) }, icon && createElement(icon, null), children)
}

function withColor(style: ButtonProps['style'], name: ButtonColor | undefined) {
  if (name === undefined || name === 'accent') return style
  const color = name.startsWith('#') ? name : `var(${buttonColorTokens[name as keyof typeof buttonColorTokens]})`
  if (typeof style === 'string') return `--button-color: ${color}; ${style}`
  return { '--button-color': color, ...style }
}
