import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { PairingAddressPanel } from '../web/devices/pairing-address-panel.tsx'
import type { PairingAddress } from '../web/devices/address.ts'

const pairingNote = 'From this page’s address. A phone needs to be on the same network to reach it.'
const codes = (element: Element | null | undefined) => [...element?.querySelectorAll('code') ?? []].map((code) => code.textContent)
const warning = (address: PairingAddress) => {
  const { container } = render(<PairingAddressPanel address={address} />)
  return container.querySelector('.alert')
}

test('the panel shows the origin in monospace, with a success pill saying the app accepts it', () => {
  render(<PairingAddressPanel address={{ origin: 'http://192.168.1.20:7875', from: 'page', problem: null }} />)
  const panel = screen.getByRole('region', { name: 'Pairing address' })
  assert.ok(panel.contains(screen.getByRole('heading', { level: 2, name: 'Pairing address' })))
  assert.equal(panel.querySelector('code')?.textContent, 'http://192.168.1.20:7875')
  assert.ok(panel.querySelector('.pill')?.classList.contains('pill--success'))
  assert.equal(panel.querySelector('.pill')?.textContent, 'The app accepts it')
  assert.ok(document.querySelector('.alert') === null)
})

test('an address from the page has the note on where it came from', () => {
  render(<PairingAddressPanel address={{ origin: 'http://192.168.1.20:7875', from: 'page', problem: null }} />)
  assert.equal(screen.getByText(pairingNote).tagName, 'P')
})

test('an address from publicUrl has no note', () => {
  render(<PairingAddressPanel address={{ origin: 'https://pawlaroid.example.com', from: 'publicUrl', problem: null }} />)
  assert.equal(screen.getByRole('region', { name: 'Pairing address' }).querySelector('code')?.textContent, 'https://pawlaroid.example.com')
  assert.ok(screen.queryByText(pairingNote) === null)
})

test('a page address on localhost is a warning in place of the panel, telling the user to open the Pi’s address or set publicUrl', () => {
  const alert = warning({ origin: 'http://localhost:7875', from: 'page', problem: 'localhost' })
  assert.equal(alert?.classList.contains('alert--warning'), true)
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'Phones can’t reach localhost')
  assert.equal(alert?.querySelector('.alert-title + *')?.textContent, 'You opened Pawlaroid at http://localhost:7875, and to a phone, localhost is the phone itself. Open Pawlaroid at the Pi’s address instead, like http://192.168.1.20:7875, or set publicUrl in settings.json.')
  assert.deepEqual(codes(alert), ['http://localhost:7875', 'http://192.168.1.20:7875', 'publicUrl', 'settings.json'])
  assert.ok(screen.queryByText('Pairing address') === null)
  assert.ok(screen.queryByText('The app accepts it') === null)
})

test('a page address on plain http off the local network, like a Tailscale IP, is a warning saying the app needs https for it', () => {
  const alert = warning({ origin: 'http://100.101.102.103:7875', from: 'page', problem: 'plain-http' })
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'The app needs https for this address')
  assert.equal(alert?.querySelector('.alert-title + *')?.textContent, 'You opened Pawlaroid at http://100.101.102.103:7875, and the app only uses plain http on a local network. Open Pawlaroid at the Pi’s local IP address instead, like http://192.168.1.20:7875, or set publicUrl in settings.json to an https address.')
  assert.deepEqual(codes(alert), ['http://100.101.102.103:7875', 'http://192.168.1.20:7875', 'publicUrl', 'settings.json'])
})

test('a publicUrl on localhost says to change publicUrl in settings.json to an address a phone can reach', () => {
  const alert = warning({ origin: 'http://localhost:7875', from: 'publicUrl', problem: 'localhost' })
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'Phones can’t reach localhost')
  assert.equal(alert?.querySelector('.alert-title + *')?.textContent, 'Your publicUrl is http://localhost:7875, and to a phone, localhost is the phone itself. Change publicUrl in settings.json to an address a phone can reach, like http://192.168.1.20:7875 or https://pawlaroid.example.com.')
  assert.deepEqual(codes(alert), ['publicUrl', 'http://localhost:7875', 'publicUrl', 'settings.json', 'http://192.168.1.20:7875', 'https://pawlaroid.example.com'])
})

test('a publicUrl on plain http off the local network says to change it to https or to the Pi’s local IP address', () => {
  const alert = warning({ origin: 'http://pi.lan', from: 'publicUrl', problem: 'plain-http' })
  assert.equal(alert?.querySelector('.alert-title')?.textContent, 'The app needs https for this address')
  assert.equal(alert?.querySelector('.alert-title + *')?.textContent, 'Your publicUrl is http://pi.lan, and the app only uses plain http on a local network. Change publicUrl in settings.json to an https address, like https://pawlaroid.example.com, or to the Pi’s local IP address, like http://192.168.1.20:7875.')
  assert.deepEqual(codes(alert), ['publicUrl', 'http://pi.lan', 'publicUrl', 'settings.json', 'https://pawlaroid.example.com', 'http://192.168.1.20:7875'])
})
