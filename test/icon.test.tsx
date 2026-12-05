import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render } from '@testing-library/preact'
import { Icon, type IconName } from '../web/components/icon.tsx'

const names: IconName[] = ['auto', 'light', 'dark', 'close']

for (const name of names) {
  test(`an Icon named ${name} draws a 24-by-24 SVG hidden from screen readers`, () => {
    const { container } = render(<Icon name={name} />)
    const svg = container.querySelector('svg')
    assert.ok(svg)
    assert.equal(svg.getAttribute('viewBox'), '0 0 24 24')
    assert.equal(svg.getAttribute('aria-hidden'), 'true')
    assert.ok(svg.querySelector('path, circle'))
  })
}

test('each Icon name draws a shape of its own', () => {
  const drawings = names.map((name) => render(<Icon name={name} />).container.innerHTML)
  assert.equal(new Set(drawings).size, names.length)
})

test('an Icon passes its other props on', () => {
  const { container } = render(<Icon name="close" class="big" data-icon="close" />)
  const svg = container.querySelector('svg')
  assert.equal(svg?.getAttribute('class'), 'big')
  assert.equal(svg?.getAttribute('data-icon'), 'close')
  assert.equal(svg?.getAttribute('aria-hidden'), 'true')
})
