import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { fireEvent, render, screen, within } from '@testing-library/preact'
import { TopBar } from '../web/components/top-bar.tsx'

test('the TopBar has a home link named Pawlaroid that goes to /dashboard', () => {
  render(<TopBar />)
  assert.equal(screen.getByRole('link', { name: 'Pawlaroid' }).getAttribute('href'), '/dashboard')
})

test('Settings is a link to /', () => {
  render(<TopBar />)
  assert.equal(screen.getByRole('link', { name: 'Settings' }).getAttribute('href'), '/')
})

test('Sign out is a link to /auth/logout', () => {
  render(<TopBar />)
  assert.equal(screen.getByRole('link', { name: 'Sign out' }).getAttribute('href'), '/auth/logout')
})

test('Settings and Sign out are in a navigation landmark named Account', () => {
  render(<TopBar />)
  const nav = within(screen.getByRole('navigation', { name: 'Account' }))
  assert.ok(nav.queryByRole('link', { name: 'Settings' }) !== null)
  assert.ok(nav.queryByRole('link', { name: 'Sign out' }) !== null)
})

function renderOpenable() {
  render(<><TopBar /><button type="button">Outside</button></>)
  const menu = screen.getByRole('button', { name: 'Menu' })
  return { menu, outside: screen.getByRole('button', { name: 'Outside' }) }
}

function panel() {
  return screen.queryAllByRole('navigation', { name: 'Account' }).find((nav) => nav.classList.contains('top-bar-panel'))
}

test('the menu button is named Menu and starts collapsed, with no panel', () => {
  const { menu } = renderOpenable()
  assert.equal(menu.getAttribute('aria-expanded'), 'false')
  assert.equal(panel(), undefined)
})

test('pressing the menu button shows Settings and Sign out in a panel it controls', () => {
  const { menu } = renderOpenable()
  fireEvent.click(menu)
  assert.equal(menu.getAttribute('aria-expanded'), 'true')
  const open = panel()
  assert.ok(open)
  assert.equal(menu.getAttribute('aria-controls'), open.id)
  assert.notEqual(open.id, '')
  const links = within(open)
  assert.equal(links.getByRole('link', { name: 'Settings' }).getAttribute('href'), '/')
  assert.equal(links.getByRole('link', { name: 'Sign out' }).getAttribute('href'), '/auth/logout')
})

test('pressing the menu button again closes the panel', () => {
  const { menu } = renderOpenable()
  fireEvent.click(menu)
  fireEvent.click(menu)
  assert.equal(menu.getAttribute('aria-expanded'), 'false')
  assert.equal(panel(), undefined)
})

test('Escape closes the panel and puts focus back on the menu button', () => {
  const { menu } = renderOpenable()
  fireEvent.click(menu)
  const settings = within(panel()!).getByRole('link', { name: 'Settings' })
  settings.focus()
  fireEvent.keyDown(settings, { key: 'Escape' })
  assert.equal(panel(), undefined)
  assert.ok(document.activeElement === menu)
})

test('a pointerdown outside closes the panel, and one inside does not', () => {
  const { menu, outside } = renderOpenable()
  fireEvent.click(menu)
  fireEvent.pointerDown(within(panel()!).getByRole('link', { name: 'Sign out' }))
  assert.ok(panel() !== undefined)
  fireEvent.pointerDown(outside)
  assert.equal(panel(), undefined)
  assert.equal(menu.getAttribute('aria-expanded'), 'false')
})

test('focus moving to an element outside closes the panel, and moving within does not', () => {
  const { menu, outside } = renderOpenable()
  fireEvent.click(menu)
  const settings = within(panel()!).getByRole('link', { name: 'Settings' })
  fireEvent(menu, new FocusEvent('focusout', { bubbles: true, relatedTarget: settings }))
  assert.ok(panel() !== undefined)
  fireEvent(settings, new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }))
  assert.equal(panel(), undefined)
})
