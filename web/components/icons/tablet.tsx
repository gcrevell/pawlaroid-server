import { Svg, type IconProps } from './svg.tsx'

export function Tablet(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <path d="M11 18h2" />
    </Svg>
  )
}
