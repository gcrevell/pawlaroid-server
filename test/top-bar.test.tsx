import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen, within } from '@testing-library/preact'
import { TopBar } from '../web/components/top-bar.tsx'

test('the TopBar has a home link named Pawlaroid that goes to /', () => {
  render(<TopBar />)
  assert.equal(screen.getByRole('link', { name: 'Pawlaroid' }).getAttribute('href'), '/')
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
