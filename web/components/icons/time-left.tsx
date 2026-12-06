import { Svg, type IconProps } from './svg.tsx'

export function TimeLeft(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2M10 2h4" />
    </Svg>
  )
}
