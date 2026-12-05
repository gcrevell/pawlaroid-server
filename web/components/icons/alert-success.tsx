import { Svg, type IconProps } from './svg.tsx'

export function AlertSuccess(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m8 12 3 3 5-6" />
    </Svg>
  )
}
