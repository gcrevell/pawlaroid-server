import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { isLanHost, pairingAddress } from '../web/devices/address.ts'

test('publicUrl wins over the page origin, and only its origin is kept', () => {
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', 'https://pawlaroid.example.com/'), { origin: 'https://pawlaroid.example.com', from: 'publicUrl', problem: null })
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', 'https://pawlaroid.example.com/app?x=1'), { origin: 'https://pawlaroid.example.com', from: 'publicUrl', problem: null })
})

test('without a publicUrl the page origin is the address', () => {
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', null), { origin: 'http://192.168.1.20:7875', from: 'page', problem: null })
})

test('a loopback or unspecified host is the localhost problem over http or https', () => {
  for (const host of ['localhost', 'localhost.', 'pawlaroid.localhost', '127.0.0.1', '127.0.0.2', '127.255.255.254', '[::1]', '[::ffff:127.0.0.1]', '0.0.0.0', '[::]']) {
    assert.equal(pairingAddress(`http://${host}:7875`, null).problem, 'localhost', host)
    assert.equal(pairingAddress(`https://${host}`, null).problem, 'localhost', host)
  }
})

test('a host is judged as URL writes it, so numeric and uppercase forms count', () => {
  for (const host of ['127.1', '2130706433', '0x7f.1', 'LOCALHOST']) {
    assert.equal(pairingAddress(`http://${host}:7875`, null).problem, 'localhost', host)
  }
  for (const host of ['0xa.1', '[FD12::1]', 'Pawlaroid.LOCAL']) {
    assert.equal(pairingAddress(`http://${host}:7875`, null).problem, null, host)
  }
})

test('a trailing dot does not change what a name is', () => {
  assert.equal(pairingAddress('http://pawlaroid.:7875', null).problem, null)
  assert.equal(pairingAddress('http://pawlaroid.local.:7875', null).problem, null)
  assert.equal(pairingAddress('http://pi.lan.:7875', null).problem, 'plain-http')
})

test('plain http that is not on the LAN is the plain-http problem', () => {
  assert.equal(pairingAddress('http://pi.lan:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://203.0.113.7:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://[2001:db8::1]:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://100.64.0.5:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://172.32.0.1:7875', null).problem, 'plain-http')
  assert.equal(pairingAddress('http://[::ffff:192.168.1.1]:7875', null).problem, 'plain-http')
})

test('plain http to a LAN address is fine', () => {
  for (const host of ['10.0.0.5', '172.16.0.1', '172.31.255.254', '192.168.1.20', '169.254.10.1', '[fd12:3456::1]', '[fc00::1]', '[fe80::1]', 'pawlaroid.local', 'pawlaroid']) {
    assert.equal(pairingAddress(`http://${host}:7875`, null).problem, null, host)
  }
})

test('https to a public name is fine', () => {
  assert.equal(pairingAddress('https://pawlaroid.example.com', null).problem, null)
})

test('a set publicUrl has the same problems, whatever port, path or query it has', () => {
  assert.equal(pairingAddress('http://192.168.1.20:7875', 'http://pawlaroid.example.com').problem, 'plain-http')
  assert.equal(pairingAddress('http://192.168.1.20:7875', 'http://localhost:7875').problem, 'localhost')
  assert.equal(pairingAddress('https://pawlaroid.example.com', 'http://192.168.1.20:7875').problem, null)
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', 'http://localhost:7875/path?x=1'), { origin: 'http://localhost:7875', from: 'publicUrl', problem: 'localhost' })
  assert.deepEqual(pairingAddress('http://192.168.1.20:7875', 'http://pawlaroid.example.com:8080/'), { origin: 'http://pawlaroid.example.com:8080', from: 'publicUrl', problem: 'plain-http' })
})

test('an address that is not http or https throws, and names the argument', () => {
  for (const publicUrl of ['pawlaroid.example.com', 'localhost:7875', 'not a url', '', 'ftp://pawlaroid.example.com']) {
    assert.throws(() => pairingAddress('http://192.168.1.20:7875', publicUrl), { message: `pairingAddress needs publicUrl to be an http or https address like "https://pawlaroid.example.com", and got ${JSON.stringify(publicUrl)}.` })
  }
  assert.throws(() => pairingAddress('', null), { message: 'pairingAddress needs pageOrigin to be an http or https address like "http://192.168.1.20:7875", and got "".' })
})

test('isLanHost follows the app rule for each range edge', () => {
  for (const host of ['10.255.255.255', '172.16.0.0', '172.31.0.0', '192.168.0.0', '169.254.0.0', '[fc00::]', '[fdff::1]', '[fe80::1]', '[febf::1]', 'printer.local', 'nas']) {
    assert.equal(isLanHost(host), true, host)
  }
  for (const host of ['9.255.255.255', '11.0.0.1', '172.15.0.1', '172.32.0.1', '192.167.0.1', '192.169.0.1', '169.253.0.1', '100.64.0.1', '[fbff::1]', '[fe00::1]', '[fec0::1]', '[2001:db8::1]', '[::1]', '[::]', '10.example.com', 'pi.lan', 'example.com']) {
    assert.equal(isLanHost(host), false, host)
  }
})

test('isLanHost lowercases the host and ignores one trailing dot', () => {
  for (const host of ['Printer.LOCAL', 'printer.local.', 'NAS', 'nas.', '[FD12::1]']) {
    assert.equal(isLanHost(host), true, host)
  }
  assert.equal(isLanHost('Pi.LAN.'), false)
})
