import type { SVGAttributes } from 'preact'

export type IconProps = SVGAttributes<SVGSVGElement>

export function Svg(props: IconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...props} />
}
