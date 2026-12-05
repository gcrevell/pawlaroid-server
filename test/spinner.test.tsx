import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { Spinner } from '../web/components/spinner.tsx'

test('a Spinner shows its label beside the ring, where it is read out', () => {
  const { container } = render(<Spinner label="Loading" />)
  assert.equal(container.querySelector('.labeled-spinner')?.textContent, 'Loading')
  assert.ok(screen.getByText('Loading'))
})

test('a Spinner hides its ring from screen readers', () => {
  const { container } = render(<Spinner label="Loading" />)
  const ring = container.querySelector('.spinner')
  assert.equal(ring?.getAttribute('aria-hidden'), 'true')
  assert.equal(ring?.textContent, '')
})

test('a large Spinner has spinner--lg on its ring, and a default one does not', () => {
  const { container } = render(<Spinner label="Making a code…" large />)
  assert.ok(container.querySelector('.spinner')?.classList.contains('spinner--lg'))
  const other = render(<Spinner label="Loading" />)
  assert.equal(other.container.querySelector('.spinner')?.classList.contains('spinner--lg'), false)
})
