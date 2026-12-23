import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { beforeEach, test } from 'node:test'
import type { Window as HappyWindow } from 'happy-dom'
import { fireEvent, render, screen, within } from '@testing-library/preact'
import { TopBar } from '../web/components/top-bar.tsx'

test('the TopBar has a home link named Pawlaroid that goes to /dashboard', () => {
  render(<TopBar />)
  assert.equal(screen.getByRole('link', { name: 'Pawlaroid' }).getAttribute('href'), '/dashboard')
})

function openAt(path: string) {
  (window as unknown as HappyWindow).happyDOM.setURL(`http://localhost:7875${path}`)
}

beforeEach(() => openAt('/dashboard'))

test('Dashboard and Settings are links to /dashboard and /settings in a navigation named Main', () => {
  render(<TopBar />)
  const nav = within(screen.getByRole('navigation', { name: 'Main' }))
  assert.equal(nav.getByRole('link', { name: 'Dashboard' }).getAttribute('href'), '/dashboard')
  assert.equal(nav.getByRole('link', { name: 'Settings' }).getAttribute('href'), '/settings')
})

test('Sign out is a link to /auth/logout, alone in a navigation named Account', () => {
  render(<TopBar />)
  const nav = within(screen.getByRole('navigation', { name: 'Account' }))
  assert.equal(nav.getByRole('link', { name: 'Sign out' }).getAttribute('href'), '/auth/logout')
  assert.equal(nav.getAllByRole('link').length, 1)
})

function currentPages() {
  return screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)
}

test('at /dashboard only Dashboard is marked as the open page', () => {
  render(<TopBar />)
  assert.deepEqual(currentPages(), ['Dashboard'])
})

test('at /settings and the pages under it only Settings is marked as the open page', () => {
  for (const path of ['/settings', '/settings/devices']) {
    openAt(path)
    const { unmount } = render(<TopBar />)
    assert.deepEqual(currentPages(), ['Settings'], path)
    unmount()
  }
})

test('at any other page nothing is marked as the open page', () => {
  openAt('/settingsfoo')
  render(<TopBar />)
  assert.deepEqual(currentPages(), [])
})

function renderOpenable() {
  render(<><TopBar /><button type="button">Outside</button></>)
  const menu = screen.getByRole('button', { name: 'Menu' })
  return { menu, outside: screen.getByRole('button', { name: 'Outside' }) }
}

function panel() {
  return screen.queryAllByRole('navigation', { name: 'Main' }).find((nav) => nav.classList.contains('top-bar-panel'))
}

test('the menu button is named Menu and starts collapsed, with no panel', () => {
  const { menu } = renderOpenable()
  assert.equal(menu.getAttribute('aria-expanded'), 'false')
  assert.equal(panel(), undefined)
})

test('pressing the menu button shows Dashboard, Settings and Sign out in a panel named Main that it controls', () => {
  const { menu } = renderOpenable()
  fireEvent.click(menu)
  assert.equal(menu.getAttribute('aria-expanded'), 'true')
  const open = panel()
  assert.ok(open)
  assert.equal(menu.getAttribute('aria-controls'), open.id)
  assert.notEqual(open.id, '')
  const links = within(open)
  assert.deepEqual(links.getAllByRole('link').map((link) => link.getAttribute('href')), ['/dashboard', '/settings', '/auth/logout'])
})

test('Dashboard, Settings and Sign out are plain links, not buttons, in the bar and in the menu', () => {
  const { menu } = renderOpenable()
  fireEvent.click(menu)
  const links = screen.getAllByRole('link', { name: /^(Dashboard|Settings|Sign out)$/ })
  assert.equal(links.length, 6)
  assert.deepEqual(links.filter((link) => link.classList.contains('button')).map((link) => link.textContent), [])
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
