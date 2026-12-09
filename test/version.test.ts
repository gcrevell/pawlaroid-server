import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { serverVersion } from '../server/version.ts'

test('the version comes from PAWLAROID_VERSION', () => {
  assert.equal(serverVersion({ PAWLAROID_VERSION: '2026.11.3' }), '2026.11.3')
})

test('the version is dev when PAWLAROID_VERSION is unset or empty', () => {
  assert.equal(serverVersion({}), 'dev')
  assert.equal(serverVersion({ PAWLAROID_VERSION: '' }), 'dev')
})
