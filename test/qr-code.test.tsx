import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import qrcode from 'qrcode-generator'
import { QrCode } from '../web/devices/qr-code.tsx'

const address = 'https://pi.lan/pair?server=http%3A%2F%2F192.168.1.20%3A7875&code=7KQ2-M9XD-PL4R'
const label = 'QR code to pair the Pupload app'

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

test('a crumbled QrCode has the same dots as the full one but no finders, no role and no label, and is hidden from screen readers', () => {
  const full = render(<QrCode text={address} label={label} />).container.querySelector('svg')
  const { container } = render(<QrCode text={address} crumbled />)
  const svg = container.querySelector('svg')
  assert.ok(svg?.classList.contains('qr-code--crumbled'))
  assert.ok(svg?.classList.contains('qr-code'))
  assert.equal(svg?.getAttribute('aria-hidden'), 'true')
  assert.equal(svg?.getAttribute('role'), null)
  assert.equal(svg?.getAttribute('aria-label'), null)
  assert.equal(container.querySelectorAll('rect').length, 0)
  assert.equal(svg?.querySelectorAll('circle').length, full?.querySelectorAll('circle').length)
  assert.equal(svg?.innerHTML, [...(full?.querySelectorAll('circle') ?? [])].map((circle) => circle.outerHTML).join(''))
})

test('a crumbled QrCode is the same on every render', () => {
  const first = render(<QrCode text={address} crumbled />).container.innerHTML
  const second = render(<QrCode text={address} crumbled />).container.innerHTML
  assert.equal(first, second)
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
