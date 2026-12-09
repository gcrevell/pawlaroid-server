import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { Wordmark } from '../web/components/wordmark.tsx'

test('a Wordmark says Pawlaroid', () => {
  render(<Wordmark />)
  assert.equal(screen.getByText('Pawlaroid').textContent?.trim(), 'Pawlaroid')
})

test('a Wordmark hides its tile from screen readers', () => {
  const { container } = render(<Wordmark />)
  const tile = container.querySelector('.wordmark-tile')
  assert.equal(tile?.getAttribute('aria-hidden'), 'true')
  assert.ok(tile?.querySelector('svg'))
})

test('each Wordmark on a page has a mask id of its own', () => {
  const { container } = render(<><Wordmark /><Wordmark /></>)
  const masks = [...container.querySelectorAll('mask')]
  assert.equal(masks.length, 2)
  assert.notEqual(masks[0].id, masks[1].id)
  for (const mask of masks) {
    assert.ok(mask.id)
    assert.equal(container.querySelectorAll(`[mask="url(#${mask.id})"]`).length, 1)
  }
})
