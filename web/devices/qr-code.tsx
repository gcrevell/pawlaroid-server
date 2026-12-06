import qrcode from 'qrcode-generator'
import { useMemo } from 'preact/hooks'

// A crumbled or signed-in QR is decoration, hidden from screen readers. CSS hides the crumbled one's corner squares so it can't be scanned.
export type QrCodeProps = { text: string, label: string } | { text: string, crumbled: true } | { text: string, signedIn: true }

const ink = '#1A1824'
const finderSize = 7

function darkModules(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const size = qr.getModuleCount()
  const finders = [[0, 0], [0, size - finderSize], [size - finderSize, 0]]
  const dots: { row: number, col: number, style: string }[] = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const inFinder = finders.some(([top, left]) => row >= top && row < top + finderSize && col >= left && col < left + finderSize)
      if (qr.isDark(row, col) && !inFinder) dots.push({ row, col, style: dotStyle(row, col, size) })
    }
  }
  return { size, finders, dots }
}

// --d is how far a dot is from the middle (0 to 1) and --r is a fixed stand-in for chance (0 to 1), so CSS can stagger the dots.
function dotStyle(row: number, col: number, size: number) {
  const distance = Math.hypot(col + 0.5 - size / 2, row + 0.5 - size / 2) / (size / Math.SQRT2)
  const chance = (Math.imul(row * 1000 + col, 2654435761) >>> 16) / 65536
  return `--d:${distance.toFixed(2)};--r:${chance.toFixed(2)}`
}

export function QrCode(props: QrCodeProps) {
  const { size, finders, dots } = useMemo(() => darkModules(props.text), [props.text])
  const variant = 'crumbled' in props ? ' qr-code--crumbled' : 'signedIn' in props ? ' qr-code--signed-in' : ''
  return (
    <svg
      class={`qr-code${variant}`}
      viewBox={`0 0 ${size} ${size}`}
      {...('label' in props ? { role: 'img', 'aria-label': props.label } : { 'aria-hidden': 'true' })}
    >
      {dots.map(({ row, col, style }) => <circle key={`${row},${col}`} cx={col + 0.5} cy={row + 0.5} r="0.44" fill={ink} style={style} />)}
      {finders.map(([top, left]) => (
        <g key={`${top},${left}`} class="qr-finder">
          <rect x={left + 0.5} y={top + 0.5} width="6" height="6" rx="1.2" fill="none" stroke={ink} stroke-width="1" />
          <rect x={left + 2} y={top + 2} width="3" height="3" rx="0.75" fill={ink} />
        </g>
      ))}
    </svg>
  )
}
