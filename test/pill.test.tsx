import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { Icon } from '../web/components/icon.tsx'
import { Pill } from '../web/components/pill.tsx'

for (const tone of ['neutral', 'accent', 'success', 'warning'] as const) {
  test(`a Pill with the ${tone} tone has its class`, () => {
    render(<Pill tone={tone}>Archived</Pill>)
    const pill = screen.getByText('Archived')
    assert.equal(pill.tagName, 'SPAN')
    assert.equal(pill.className, `pill pill--${tone}`)
  })
}

test('a Pill is neutral when tone is left out', () => {
  render(<Pill>3 devices</Pill>)
  assert.equal(screen.getByText('3 devices').className, 'pill pill--neutral')
})

test('a Pill draws its icon before its words, hidden from screen readers', () => {
  const { container } = render(<Pill tone="warning" icon="alert-warning">Expired</Pill>)
  const pill = container.querySelector('.pill')
  const icon = pill?.querySelector('svg')
  assert.ok(pill?.firstChild === icon)
  assert.equal(icon?.outerHTML, render(<Icon name="alert-warning" class="pill-icon" />).container.innerHTML)
  assert.equal(icon?.getAttribute('aria-hidden'), 'true')
  assert.equal(pill?.lastChild?.textContent, 'Expired')
})

test('a Pill has no icon when icon is left out', () => {
  const { container } = render(<Pill>Archived</Pill>)
  assert.equal(container.querySelector('svg'), null)
})
