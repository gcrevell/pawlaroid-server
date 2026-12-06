import { Svg, type IconProps } from './svg.tsx'

export function Phone(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="6.5" y="2" width="11" height="20" rx="2.5" />
      <path d="M11 18h2" />
    </Svg>
  )
}
