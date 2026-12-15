import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render } from '@testing-library/preact'
import { Paw } from '../web/components/paw.tsx'

test('a Paw draws an svg hidden from screen readers', () => {
  const { container } = render(<Paw />)
  const svg = container.querySelector('svg')
  assert.ok(svg)
  assert.equal(svg.getAttribute('aria-hidden'), 'true')
})

test('a Paw passes its props on to the svg', () => {
  const { container } = render(<Paw class="big" />)
  assert.equal(container.querySelector('svg')?.getAttribute('class'), 'big')
})

test('each Paw on a page has a mask id of its own', () => {
  const { container } = render(<><Paw /><Paw /></>)
  const masks = [...container.querySelectorAll('mask')]
  assert.equal(masks.length, 2)
  assert.notEqual(masks[0].id, masks[1].id)
  for (const mask of masks) {
    assert.ok(mask.id)
    assert.equal(container.querySelectorAll(`[mask="url(#${mask.id})"]`).length, 1)
  }
})
