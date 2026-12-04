import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { deviceFields } from '../server/api/device-fields.ts'
import { HttpError } from '../server/api/http-error.ts'

const installId = '123e4567-e89b-12d3-a456-426614174000'
const good = { installId, name: 'Alex’s iPhone', model: 'iPhone16,2' }

function rejects(body: Record<string, unknown>, message: RegExp): void {
  assert.throws(() => deviceFields(body), (err) => err instanceof HttpError && err.status === 400 && message.test(err.message))
}

test('a good device comes back as sent', () => {
  assert.deepEqual(deviceFields({ device: good }), good)
})

test('an installId in upper or mixed case comes back in lowercase', () => {
  for (const sent of [installId.toUpperCase(), '123E4567-e89b-12D3-A456-426614174000']) {
    assert.equal(deviceFields({ device: { ...good, installId: sent } }).installId, installId)
  }
})

test('a name comes back trimmed', () => {
  assert.equal(deviceFields({ device: { ...good, name: '  Alex’s iPhone \n' } }).name, 'Alex’s iPhone')
})

test('a device that is missing or not an object is a 400', () => {
  for (const device of [undefined, null, 'iPhone', 7, ['a', 'b', 'c']]) {
    rejects({ device }, /^Send device as an object/)
  }
})

test('a missing field or one that is not a string is a 400', () => {
  for (const field of ['installId', 'name', 'model']) {
    rejects({ device: { ...good, [field]: undefined } }, /^Send installId, name and model, each as a string/)
    rejects({ device: { ...good, [field]: 7 } }, /^Send installId, name and model, each as a string/)
  }
})

test('an installId that is not a UUID is a 400', () => {
  const bad = [
    '',
    'not-a-uuid',
    '123e4567e89b12d3a456426614174000',
    '123e456-7e89b-12d3-a456-426614174000',
    `${installId}0`,
    '123e4567-e89b-12d3-a456-42661417400g',
    `{${installId}}`,
    `urn:uuid:${installId}`,
    ` ${installId}`,
    `${installId}\n`,
  ]
  for (const sent of bad) {
    rejects({ device: { ...good, installId: sent } }, /^A device installId is a UUID/)
  }
})

test('a name must be 1 to 64 characters after trimming', () => {
  for (const bad of ['', '   ', '\t\n', 'x'.repeat(65), '😀'.repeat(65)]) {
    rejects({ device: { ...good, name: bad } }, /^A device name is 1 to 64 characters/)
  }
  assert.equal(deviceFields({ device: { ...good, name: ` ${'x'.repeat(64)} ` } }).name, 'x'.repeat(64))
  assert.equal(deviceFields({ device: { ...good, name: '😀'.repeat(64) } }).name, '😀'.repeat(64))
})

test('a model must be 1 to 64 characters', () => {
  for (const bad of ['', 'x'.repeat(65), '😀'.repeat(65)]) {
    rejects({ device: { ...good, model: bad } }, /^A device model is 1 to 64 characters/)
  }
  assert.equal(deviceFields({ device: { ...good, model: 'x'.repeat(64) } }).model, 'x'.repeat(64))
  assert.equal(deviceFields({ device: { ...good, model: '😀'.repeat(64) } }).model, '😀'.repeat(64))
})
