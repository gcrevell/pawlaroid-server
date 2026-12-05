import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { matchPath } from '../server/api/match-path.ts'

test('a path without parameters matches only itself, with no params', () => {
  assert.deepEqual(matchPath('/api/v1/me', '/api/v1/me'), {})
  assert.equal(matchPath('/api/v1/me', '/api/v1/you'), undefined)
  assert.equal(matchPath('/api/v1/me', '/api/v1/me/'), undefined)
})

test('a parameter takes one whole segment that is not empty', () => {
  assert.deepEqual(matchPath('/things/{id}', '/things/abc123'), { id: 'abc123' })
  assert.equal(matchPath('/things/{id}', '/things/abc123/'), undefined)
  assert.equal(matchPath('/things/{id}', '/things/'), undefined)
  assert.equal(matchPath('/things/{id}/parts', '/things//parts'), undefined)
})

test('a parameter is the segment as sent, not percent-decoded, even when the encoding is malformed', () => {
  assert.deepEqual(matchPath('/things/{id}', '/things/a%2Fb'), { id: 'a%2Fb' })
  assert.deepEqual(matchPath('/things/{id}', '/things/%E0%A4%A'), { id: '%E0%A4%A' })
})
