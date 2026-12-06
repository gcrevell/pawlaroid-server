import { Svg, type IconProps } from './svg.tsx'

export function Devices(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16 7V5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" />
      <rect x="13" y="9" width="9" height="13" rx="2" />
      <path d="M17 18h1" />
    </Svg>
  )
}
