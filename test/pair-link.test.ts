import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { pairLink } from '../web/devices/pair-link.ts'

test('the link is the one in the server RFC', () => {
  assert.equal(
    pairLink('http://192.168.1.20:7875', '7KQ2-M9XD-PL4R'),
    'pupload://pair?server=http%3A%2F%2F192.168.1.20%3A7875&code=7KQ2-M9XD-PL4R',
  )
})

test('server is the origin only, with no path or trailing slash', () => {
  const expected = 'pupload://pair?server=https%3A%2F%2Fpupload.example.com&code=7KQ2-M9XD-PL4R'
  assert.equal(pairLink('https://pupload.example.com', '7KQ2-M9XD-PL4R'), expected)
  assert.equal(pairLink('https://pupload.example.com/', '7KQ2-M9XD-PL4R'), expected)
  assert.equal(pairLink('https://pupload.example.com/pupload/', '7KQ2-M9XD-PL4R'), expected)
})

test('a default port is left out of the server', () => {
  assert.equal(
    pairLink('https://pupload.example.com:443/', '7KQ2-M9XD-PL4R'),
    'pupload://pair?server=https%3A%2F%2Fpupload.example.com&code=7KQ2-M9XD-PL4R',
  )
})

test('another port and an IPv6 address stay in the server, percent-encoded', () => {
  assert.equal(
    pairLink('http://pupload.example.com:8080/pupload/', '7KQ2-M9XD-PL4R'),
    'pupload://pair?server=http%3A%2F%2Fpupload.example.com%3A8080&code=7KQ2-M9XD-PL4R',
  )
  assert.equal(
    pairLink('http://[::1]:7875', '7KQ2-M9XD-PL4R'),
    'pupload://pair?server=http%3A%2F%2F%5B%3A%3A1%5D%3A7875&code=7KQ2-M9XD-PL4R',
  )
})

test('the code is percent-encoded, so it cannot add to the link', () => {
  assert.equal(
    pairLink('http://192.168.1.20:7875', 'A&server=x#y z'),
    'pupload://pair?server=http%3A%2F%2F192.168.1.20%3A7875&code=A%26server%3Dx%23y%20z',
  )
})

test('an address that is not http or https throws, and says what it needs', () => {
  for (const origin of ['pupload://pair', 'file:///x', 'localhost:7875', '', 'not a url']) {
    assert.throws(() => pairLink(origin, '7KQ2-M9XD-PL4R'), {
      message: `pairLink needs the address people open Pupload at, like "https://pupload.example.com", and got ${JSON.stringify(origin)}.`,
    })
  }
})
