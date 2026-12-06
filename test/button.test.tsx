import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { Button } from '../web/components/button.tsx'

test('a Button is a <button> by default', () => {
  render(<Button variant="primary">Save</Button>)
  assert.equal(screen.getByRole('button', { name: 'Save' }).tagName, 'BUTTON')
})

test('a Button given href is a link', () => {
  render(<Button variant="primary" href="/devices">Devices</Button>)
  const link = screen.getByRole('link', { name: 'Devices' })
  assert.equal(link.tagName, 'A')
  assert.equal(link.getAttribute('href'), '/devices')
})

test('a Button has its variant as a class, and button--block only when asked', () => {
  render(<>
    <Button variant="primary">One</Button>
    <Button variant="secondary" block>Two</Button>
  </>)
  assert.equal(screen.getByText('One').className, 'button button--primary')
  assert.equal(screen.getByText('Two').className, 'button button--secondary button--block')
})

test('a Button passes its other props on', () => {
  render(<Button variant="primary" type="submit" disabled aria-label="Send">Go</Button>)
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Send' })
  assert.equal(button.type, 'submit')
  assert.equal(button.disabled, true)
})
