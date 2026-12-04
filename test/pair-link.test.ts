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
