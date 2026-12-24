import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { ThemePicker } from '@satellite-nebula/preact'
import { fireEvent, render, screen } from '@testing-library/preact'

const root = document.documentElement

beforeEach(() => {
  delete root.dataset.theme
  localStorage.clear()
})

function pick(name: string) {
  render(<ThemePicker storageKey="pawlaroid-theme" />)
  fireEvent.click(screen.getByRole('button', { name: /^Theme:/ }))
  fireEvent.click(screen.getByRole('button', { name }))
}

for (const [name, theme] of [['Light', 'light'], ['Dark', 'dark']] as const) {
  test(`picking ${name} saves ${theme} under pawlaroid-theme`, () => {
    pick(name)
    assert.equal(root.dataset.theme, theme)
    assert.equal(localStorage.getItem('pawlaroid-theme'), theme)
    assert.equal(localStorage.getItem('theme'), null)
  })
}

test('picking Auto clears the choice saved under pawlaroid-theme', () => {
  localStorage.setItem('pawlaroid-theme', 'dark')
  root.dataset.theme = 'dark'
  pick('Auto')
  assert.equal(root.dataset.theme, undefined)
  assert.equal(localStorage.getItem('pawlaroid-theme'), null)
})

for (const page of ['auth/login', 'auth/logout', 'auth/setup', 'dashboard', 'settings', 'settings/backup-settings', 'settings/devices']) {
  test(`${page}.html applies the choice saved under pawlaroid-theme before it paints`, () => {
    const html = readFileSync(new URL(`../web/${page}.html`, import.meta.url), 'utf8')
    assert.ok(html.includes("localStorage.getItem('pawlaroid-theme')"))
  })
}
