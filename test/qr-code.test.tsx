import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import qrcode from 'qrcode-generator'
import { QrCode } from '../web/devices/qr-code.tsx'

const address = 'https://pi.lan/pair?server=http%3A%2F%2F192.168.1.20%3A7875&code=7KQ2-M9XD-PL4R'
const label = 'QR code to pair the Pawlaroid app'

function modules(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const size = qr.getModuleCount()
  const dark: { x: number, y: number }[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inFinder = (y < 7 && x < 7) || (y < 7 && x >= size - 7) || (y >= size - 7 && x < 7)
      if (qr.isDark(y, x) && !inFinder) dark.push({ x, y })
    }
  }
  return { size, dark }
}

const centers = (points: { x: number, y: number }[]) => points.map(({ x, y }) => `${x + 0.5},${y + 0.5}`).sort()

test('a QrCode is an image named by its label', () => {
  render(<QrCode text={address} label={label} />)
  const svg = screen.getByRole('img', { name: label })
  assert.equal(svg.tagName.toLowerCase(), 'svg')
})

test('a QrCode has a viewBox of one unit per module, and a longer link gets a finer grid', () => {
  const { container } = render(<QrCode text={address} label={label} />)
  const { size } = modules(address)
  assert.equal(size, 37)
  assert.equal(container.querySelector('svg')?.getAttribute('viewBox'), '0 0 37 37')
  const short = render(<QrCode text="hi" label={label} />)
  assert.equal(short.container.querySelector('svg')?.getAttribute('viewBox'), '0 0 21 21')
})

test('a QrCode draws a dot at the center of each dark module outside the finders, with rows going down', () => {
  const { container } = render(<QrCode text={address} label={label} />)
  const { dark } = modules(address)
  const drawn = [...container.querySelectorAll('circle')]
  assert.ok(drawn.every((circle) => circle.getAttribute('r') === '0.44'))
  const drawnCenters = drawn.map((circle) => `${circle.getAttribute('cx')},${circle.getAttribute('cy')}`).sort()
  assert.deepEqual(drawnCenters, centers(dark))
  assert.notDeepEqual(centers(dark.map(({ x, y }) => ({ x: y, y: x }))), centers(dark))
})

test('a QrCode draws each finder as a ring around a rounded center, in the three corners', () => {
  const { container } = render(<QrCode text={address} label={label} />)
  const rings = [...container.querySelectorAll('rect[fill="none"]')]
  assert.deepEqual(rings.map((ring) => `${ring.getAttribute('x')},${ring.getAttribute('y')}`).sort(), ['0.5,0.5', '0.5,30.5', '30.5,0.5'])
  for (const ring of rings) {
    assert.equal(ring.getAttribute('width'), '6')
    assert.equal(ring.getAttribute('height'), '6')
    assert.equal(ring.getAttribute('rx'), '1.2')
    assert.equal(ring.getAttribute('stroke-width'), '1')
  }
  const filled = [...container.querySelectorAll('rect:not([fill="none"])')]
  assert.deepEqual(filled.map((rect) => `${rect.getAttribute('x')},${rect.getAttribute('y')}`).sort(), ['2,2', '2,32', '32,2'])
  for (const rect of filled) {
    assert.equal(rect.getAttribute('width'), '3')
    assert.equal(rect.getAttribute('height'), '3')
    assert.equal(rect.getAttribute('rx'), '0.75')
  }
})

test('a crumbled QrCode has the same dots and corners as the full one, no role and no label, is hidden from screen readers, and is the same on every render', () => {
  const full = render(<QrCode text={address} label={label} />).container.querySelector('svg')
  const { container } = render(<QrCode text={address} crumbled />)
  const svg = container.querySelector('svg')
  assert.ok(svg?.classList.contains('qr-code--crumbled'))
  assert.ok(svg?.classList.contains('qr-code'))
  assert.equal(svg?.getAttribute('aria-hidden'), 'true')
  assert.equal(svg?.getAttribute('role'), null)
  assert.equal(svg?.getAttribute('aria-label'), null)
  assert.equal(svg?.innerHTML, full?.innerHTML)
  assert.equal(render(<QrCode text={address} crumbled />).container.innerHTML, container.innerHTML)
})

test('each corner of a QrCode is a group of class qr-finder, so CSS can move the three apart', () => {
  const { container } = render(<QrCode text={address} label={label} />)
  const finders = [...container.querySelectorAll('g.qr-finder')]
  assert.equal(finders.length, 3)
  assert.ok(finders.every((finder) => finder.querySelectorAll('rect').length === 2))
})

test('each dot has --d, how far it is from the middle, and --r, a fixed stand-in for chance, both from 0 to 1, and they are the same on every render', () => {
  const dots = () => [...render(<QrCode text={address} label={label} />).container.querySelectorAll('circle')]
  const properties = (circle: Element) => /^--d:\s*(\d\.\d\d);\s*--r:\s*(\d\.\d\d);?$/.exec(circle.getAttribute('style') ?? '')?.slice(1).map(Number)
  const first = dots()
  assert.ok(first.every((circle) => properties(circle) !== undefined), 'every dot has both, to two places')
  assert.equal(dots().map((circle) => circle.getAttribute('style')).join(), first.map((circle) => circle.getAttribute('style')).join())
  const distances = first.map((circle) => properties(circle)?.[0] ?? NaN)
  const chances = first.map((circle) => properties(circle)?.[1] ?? NaN)
  assert.ok(Math.max(...distances) <= 1 && Math.min(...distances) < 0.2 && Math.max(...distances) > 0.7)
  assert.ok(Math.max(...chances) <= 1 && Math.min(...chances) < 0.1 && Math.max(...chances) > 0.9)
  assert.ok(new Set(chances).size > 50)
  const nearMiddle = first.filter((circle) => (properties(circle)?.[0] ?? 1) < 0.2)
  assert.ok(nearMiddle.every((circle) => Math.abs(Number(circle.getAttribute('cx')) - 18.5) < 8 && Math.abs(Number(circle.getAttribute('cy')) - 18.5) < 8))
})

test('a QrCode paints its dots and finders in #1A1824, and in nothing else', () => {
  const { container } = render(<QrCode text={address} label={label} />)
  const painted = [...container.querySelectorAll('[fill], [stroke]')]
  assert.ok(painted.length > 100)
  for (const element of painted) {
    assert.ok(['#1A1824', 'none', null].includes(element.getAttribute('fill')), `fill ${element.getAttribute('fill')}`)
    assert.ok(['#1A1824', null].includes(element.getAttribute('stroke')), `stroke ${element.getAttribute('stroke')}`)
  }
  assert.equal(container.querySelectorAll('[fill="#1A1824"]').length, container.querySelectorAll('circle').length + 3)
  assert.equal(container.querySelectorAll('[stroke="#1A1824"]').length, 3)
})
