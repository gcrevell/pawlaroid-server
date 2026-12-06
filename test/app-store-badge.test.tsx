import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { AppStoreBadge } from '../web/devices/app-store-badge.tsx'

const name = 'Download on the App Store'
const storePage = 'https://apps.apple.com/app/pupload/id1234567890'

test('without an href an AppStoreBadge is an image named Download on the App Store, not a link', () => {
  const { container } = render(<AppStoreBadge />)
  const badge = screen.getByRole('img', { name })
  assert.equal(badge.tagName.toLowerCase(), 'svg')
  assert.ok(container.firstElementChild === badge)
  assert.equal(screen.queryAllByRole('link').length, 0)
  assert.equal(container.querySelectorAll('a').length, 0)
})

test('with an href an AppStoreBadge is a link to it named Download on the App Store', () => {
  render(<AppStoreBadge href={storePage} />)
  const link = screen.getByRole('link', { name })
  assert.equal(link.getAttribute('href'), storePage)
  assert.ok(link.querySelector('svg[role="img"]'))
})

test('an AppStoreBadge has its name once, with or without an href', () => {
  for (const href of [undefined, storePage]) {
    const { container, unmount } = render(<AppStoreBadge href={href} />)
    const labeled = [...container.querySelectorAll('[aria-label], [aria-labelledby], title')]
    assert.deepEqual(labeled.map((element) => element.tagName.toLowerCase()), ['svg'])
    assert.equal(screen.getAllByRole(href ? 'link' : 'img', { name }).length, 1)
    assert.equal(container.textContent, '')
    unmount()
  }
})
