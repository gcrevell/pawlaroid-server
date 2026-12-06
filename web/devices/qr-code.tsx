import qrcode from 'qrcode-generator'
import { useMemo } from 'preact/hooks'

// A crumbled QR is decoration: it has no corner squares, so it can't be scanned, and is hidden from screen readers.
export type QrCodeProps = { text: string, label: string } | { text: string, crumbled: true }

const ink = '#1A1824'
const finderSize = 7

function darkModules(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const size = qr.getModuleCount()
  const finders = [[0, 0], [0, size - finderSize], [size - finderSize, 0]]
  const dots: { row: number, col: number }[] = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const inFinder = finders.some(([top, left]) => row >= top && row < top + finderSize && col >= left && col < left + finderSize)
      if (qr.isDark(row, col) && !inFinder) dots.push({ row, col })
    }
  }
  return { size, finders, dots }
}

export function QrCode(props: QrCodeProps) {
  const { size, finders, dots } = useMemo(() => darkModules(props.text), [props.text])
  const crumbled = 'crumbled' in props
  return (
    <svg
      class={crumbled ? 'qr-code qr-code--crumbled' : 'qr-code'}
      viewBox={`0 0 ${size} ${size}`}
      {...('label' in props ? { role: 'img', 'aria-label': props.label } : { 'aria-hidden': 'true' })}
    >
      {dots.map(({ row, col }) => <circle key={`${row},${col}`} cx={col + 0.5} cy={row + 0.5} r="0.44" fill={ink} />)}
      {!crumbled && finders.map(([top, left]) => (
        <g key={`${top},${left}`}>
          <rect x={left + 0.5} y={top + 0.5} width="6" height="6" rx="1.2" fill="none" stroke={ink} stroke-width="1" />
          <rect x={left + 2} y={top + 2} width="3" height="3" rx="0.75" fill={ink} />
        </g>
      ))}
    </svg>
  )
}
