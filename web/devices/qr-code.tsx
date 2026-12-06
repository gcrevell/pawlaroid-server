import qrcode from 'qrcode-generator'
import { useMemo } from 'preact/hooks'

export interface QrCodeProps {
  text: string
  label: string
}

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

export function QrCode({ text, label }: QrCodeProps) {
  const { size, finders, dots } = useMemo(() => darkModules(text), [text])
  return (
    <svg class="qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      {dots.map(({ row, col }) => <circle key={`${row},${col}`} cx={col + 0.5} cy={row + 0.5} r="0.44" fill={ink} />)}
      {finders.map(([top, left]) => (
        <g key={`${top},${left}`}>
          <rect x={left + 0.5} y={top + 0.5} width="6" height="6" rx="1.2" fill="none" stroke={ink} stroke-width="1" />
          <rect x={left + 2} y={top + 2} width="3" height="3" rx="0.75" fill={ink} />
        </g>
      ))}
    </svg>
  )
}
