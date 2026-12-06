import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render } from '@testing-library/preact'
import { Icon } from '../web/components/icon.tsx'

const icons = Object.entries(Icon)

for (const [name, Glyph] of icons) {
  test(`Icon.${name} draws a 24-by-24 SVG hidden from screen readers`, () => {
    const { container } = render(<Glyph />)
    const svg = container.querySelector('svg')
    assert.ok(svg)
    assert.equal(svg.getAttribute('viewBox'), '0 0 24 24')
    assert.equal(svg.getAttribute('aria-hidden'), 'true')
    assert.ok(svg.querySelector('path, circle'))
  })
}

test('each icon draws a shape of its own', () => {
  const drawings = icons.map(([, Glyph]) => render(<Glyph />).container.innerHTML)
  assert.equal(new Set(drawings).size, icons.length)
})

test('an icon passes its other props on', () => {
  const { container } = render(<Icon.Close class="big" data-icon="close" />)
  const svg = container.querySelector('svg')
  assert.equal(svg?.getAttribute('class'), 'big')
  assert.equal(svg?.getAttribute('data-icon'), 'close')
  assert.equal(svg?.getAttribute('aria-hidden'), 'true')
})
