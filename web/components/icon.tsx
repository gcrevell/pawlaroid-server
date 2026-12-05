import type { SVGAttributes, VNode } from 'preact'

export type IconName = 'auto' | 'light' | 'dark' | 'close'

export type IconProps = SVGAttributes<SVGSVGElement> & { name: IconName }

const shapes: Record<IconName, () => VNode> = {
  auto: () => <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" /></>,
  light: () => <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
  dark: () => <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  close: () => <path d="M6 6l12 12M18 6L6 18" />,
}

export function Icon({ name, ...svg }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...svg}>
      {shapes[name]()}
    </svg>
  )
}
