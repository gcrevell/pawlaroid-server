import { Svg, type IconProps } from './svg.tsx'

export function AlertError(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4M12 16h.01" />
    </Svg>
  )
}
