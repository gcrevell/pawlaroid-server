import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { PairingAddressPanel } from '../web/devices/pairing-address-panel.tsx'
import type { PairingAddress } from '../web/devices/address.ts'

const pairingNote = 'From this page’s address. A phone needs to be on the same network to reach it.'
const codes = (element: Element | null) => [...element?.querySelectorAll('code') ?? []].map((code) => code.textContent)
const warning = (address: PairingAddress) => {
  const { container } = render(<PairingAddressPanel address={address} />)
  return container.querySelector('.alert')
}

test('the panel shows the origin in monospace, with a success pill saying the app accepts it', () => {
  render(<PairingAddressPanel address={{ origin: 'http://192.168.1.20:7875', from: 'page', problem: null }} />)
  const panel = screen.getByRole('region', { name: 'Pairing address' })
  assert.equal(panel.querySelector('code')?.textContent, 'http://192.168.1.20:7875')
  assert.equal(panel.querySelector('.pill')?.className, 'pill pill--success')
  assert.equal(panel.querySelector('.pill')?.textContent, 'The app accepts it')
  assert.ok(document.querySelector('.alert') === null)
})

test('an address from the page has the note on where it came from', () => {
  render(<PairingAddressPanel address={{ origin: 'http://192.168.1.20:7875', from: 'page', problem: null }} />)
  assert.equal(screen.getByText(pairingNote).tagName, 'P')
})

test('an address from publicUrl has no note', () => {
  render(<PairingAddressPanel address={{ origin: 'https://pupload.example.com', from: 'publicUrl', problem: null }} />)
  assert.equal(screen.getByRole('region', { name: 'Pairing address' }).querySelector('code')?.textContent, 'https://pupload.example.com')
  assert.ok(screen.queryByText(pairingNote) === null)
})

test('a page address on localhost is a warning in place of the panel, telling the user to open the Pi’s address or set publicUrl', () => {
  const alert = warning({ origin: 'http://localhost:7875', from: 'page', problem: 'localhost' })
  assert.equal(alert?.className, 'alert alert--warning')
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'Phones can’t reach localhost')
  assert.deepEqual(codes(alert ?? null), ['http://localhost:7875', 'http://192.168.1.20:7875', 'publicUrl', 'settings.json'])
  assert.ok(alert?.textContent?.includes('Open Pupload at the Pi’s address instead'))
  assert.ok(screen.queryByText('Pairing address') === null)
  assert.ok(screen.queryByText('The app accepts it') === null)
})

test('a page address on plain http is a warning saying the app will refuse it', () => {
  const alert = warning({ origin: 'http://pi.lan:7875', from: 'page', problem: 'plain-http' })
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'The app needs https for a domain name')
  assert.deepEqual(codes(alert ?? null), ['http://pi.lan:7875', 'http://192.168.1.20:7875', 'publicUrl', 'settings.json'])
  assert.ok(alert?.textContent?.includes('the app won’t connect to a domain name over plain http'))
  assert.ok(alert?.textContent?.includes('Open Pupload at the Pi’s IP address instead'))
})

for (const problem of ['localhost', 'plain-http'] as const) {
  test(`a publicUrl with the ${problem} problem says to fix publicUrl in settings.json, not to open Pupload elsewhere`, () => {
    const alert = warning({ origin: 'http://pi.lan', from: 'publicUrl', problem })
    assert.ok(alert?.textContent?.includes('Change publicUrl in settings.json to'))
    assert.ok(!alert?.textContent?.includes('Open Pupload'))
    assert.ok(!alert?.textContent?.includes('You opened'))
    assert.deepEqual(codes(alert ?? null).slice(0, 3), ['publicUrl', 'http://pi.lan', 'publicUrl'])
  })
}
