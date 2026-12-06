import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { deviceKind } from '../web/devices/device-kind.ts'

test('an iPad identifier is a tablet', () => {
  assert.equal(deviceKind('iPad16,3'), 'tablet')
  assert.equal(deviceKind('iPad8,1'), 'tablet')
})

test('an iPhone identifier is a phone', () => {
  assert.equal(deviceKind('iPhone17,1'), 'phone')
})

test('an identifier it does not know is a phone', () => {
  assert.equal(deviceKind('Watch7,1'), 'phone')
  assert.equal(deviceKind(''), 'phone')
})

test('only the start of the identifier counts, in its own case', () => {
  assert.equal(deviceKind('MyiPad1,1'), 'phone')
  assert.equal(deviceKind('ipad16,3'), 'phone')
})
