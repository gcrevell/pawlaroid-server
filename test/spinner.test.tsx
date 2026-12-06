import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { Spinner } from '../web/components/spinner.tsx'

test('a Spinner reads out its label after the ring, with no live region of its own', () => {
  const { container } = render(<Spinner label="Loading" />)
  const root = container.querySelector('.labeled-spinner')
  assert.deepEqual(Array.from(root?.childNodes ?? [], (node) => node.nodeName), ['SPAN', '#text'])
  assert.equal(root?.lastChild?.textContent, 'Loading')
  assert.equal(screen.getByText('Loading').closest('[aria-hidden]')?.outerHTML, undefined)
  assert.equal(container.querySelector('[role], [aria-live]')?.outerHTML, undefined)
})

test('a Spinner hides its ring from screen readers', () => {
  const { container } = render(<Spinner label="Loading" />)
  const ring = container.querySelector('.spinner')
  assert.equal(ring?.getAttribute('aria-hidden'), 'true')
  assert.equal(ring?.textContent, '')
})

test('a large Spinner has spinner--lg on its ring, and a small or default one does not', () => {
  const { container } = render(<Spinner label="Making a code…" size="large" />)
  assert.ok(container.querySelector('.spinner')?.classList.contains('spinner--lg'))
  const small = render(<Spinner label="Loading" size="small" />)
  assert.equal(small.container.querySelector('.spinner')?.classList.contains('spinner--lg'), false)
  const other = render(<Spinner label="Loading" />)
  assert.equal(other.container.querySelector('.spinner')?.classList.contains('spinner--lg'), false)
})
