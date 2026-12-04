import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { isLanHost, pairingAddress } from '../web/devices/address.ts'

test('publicUrl wins over the page origin, and only its origin is kept', () => {
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', 'https://pupload.example.com/'), { origin: 'https://pupload.example.com', from: 'publicUrl', problem: null })
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', 'https://pupload.example.com/app?x=1'), { origin: 'https://pupload.example.com', from: 'publicUrl', problem: null })
})

test('without a publicUrl the page origin is the address', () => {
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', null), { origin: 'http://192.168.1.20:7875', from: 'page', problem: null })
})

test('localhost, 127.0.0.1 and ::1 are the localhost problem', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(pairingAddress(`http://${host}:7875`, null).problem, 'localhost')
    assert.equal(pairingAddress(`https://${host}`, null).problem, 'localhost')
  }
})

test('plain http that is not on the LAN is the plain-http problem', () => {
  assert.equal(pairingAddress('http://pi.lan:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://203.0.113.7:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://[2001:db8::1]:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://100.64.0.5:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://172.32.0.1:7875', null).problem, 'plain-http')
})

test('plain http to a LAN address is fine', () => {
  for (const host of ['10.0.0.5', '172.16.0.1', '172.31.255.254', '192.168.1.20', '169.254.10.1', '[fd12:3456::1]', '[fc00::1]', '[fe80::1]', 'pupload.local', 'pupload']) {
    assert.equal(pairingAddress(`http://${host}:7875`, null).problem, null, host)
  }
})

test('https to a public name is fine', () => {
  assert.equal(pairingAddress('https://pupload.example.com', null).problem, null)
})

test('a set publicUrl has the same problems', () => {
  assert.equal(pairingAddress('http://192.168.1.20:7875', 'http://pupload.example.com').problem, 'plain-http')
  assert.equal(pairingAddress('http://192.168.1.20:7875', 'http://localhost:7875').problem, 'localhost')
  assert.equal(pairingAddress('https://pupload.example.com', 'http://192.168.1.20:7875').problem, null)
})

test('isLanHost follows the app rule for each range edge', () => {
  for (const host of ['10.255.255.255', '172.16.0.0', '172.31.0.0', '192.168.0.0', '169.254.0.0', '[fc00::]', '[fdff::1]', '[fe80::1]', '[febf::1]', 'printer.local', 'nas']) {
    assert.equal(isLanHost(host), true, host)
  }
  for (const host of ['9.255.255.255', '11.0.0.1', '172.15.0.1', '172.32.0.1', '192.167.0.1', '192.169.0.1', '169.253.0.1', '100.64.0.1', '[fbff::1]', '[fe00::1]', '[fec0::1]', '[2001:db8::1]', '[::1]', '10.example.com', 'pi.lan', 'example.com']) {
    assert.equal(isLanHost(host), false, host)
  }
})
