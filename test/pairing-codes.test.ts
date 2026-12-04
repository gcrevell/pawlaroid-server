import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createPairingCodes, type PairingCodes } from '../server/sessions/pairing-codes.ts'

const minute = 60 * 1000

function setup(): { codes: PairingCodes; at: (ms: number) => void } {
  let t = 0
  return { codes: createPairingCodes(() => t), at: (ms) => { t = ms } }
}

test('a code is 12 characters of the alphabet in three groups of four, and expires in 3 minutes', () => {
  const { codes, at } = setup()
  at(1000)
  const { id, code, expiresAt } = codes.create(1)
  assert.match(code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/)
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  assert.equal(expiresAt, 1000 + 3 * minute)
})

test('a code redeems once, for the user and id it was made for', () => {
  const { codes } = setup()
  const { id, code } = codes.create(7)
  assert.deepEqual(codes.redeem(code), { userId: 7, id })
  assert.equal(codes.redeem(code), undefined)
})

test('a code that was never made does not redeem', () => {
  const { codes } = setup()
  codes.create(1)
  assert.equal(codes.redeem('AAAA-AAAA-AAAA'), undefined)
})

test('a code redeems until its 3 minutes are up', () => {
  const { codes, at } = setup()
  const { code } = codes.create(1)
  at(3 * minute - 1)
  assert.ok(codes.redeem(code))
})

test('a code stops redeeming the moment its 3 minutes are up, even right after another call', () => {
  const { codes, at } = setup()
  const { id, code } = codes.create(1)
  at(3 * minute - 1)
  assert.equal(codes.status(1, id).status, 'pending')
  at(3 * minute)
  assert.equal(codes.redeem(code), undefined)
})

test('a code typed by hand in lower case, with spaces, redeems', () => {
  const { codes } = setup()
  const { id, code } = codes.create(1)
  assert.deepEqual(codes.redeem(code.toLowerCase().replaceAll('-', ' ')), { userId: 1, id })
})

test('a new code cancels the same user\'s previous one, and leaves other users alone', () => {
  const { codes } = setup()
  const first = codes.create(1)
  const other = codes.create(2)
  const second = codes.create(1)
  assert.equal(codes.redeem(first.code), undefined)
  assert.equal(codes.status(1, first.id).status, 'expired')
  assert.equal(codes.status(1, second.id).status, 'pending')
  assert.ok(codes.redeem(other.code))
  assert.ok(codes.redeem(second.code))
})

test('a code reads pending, then used with its device, then expired after its 3 minutes', () => {
  const { codes, at } = setup()
  const { id, code } = codes.create(1)
  assert.deepEqual(codes.status(1, id), { status: 'pending', deviceId: null })

  codes.redeem(code)
  assert.deepEqual(codes.status(1, id), { status: 'used', deviceId: null })
  codes.recordDevice(id, 42)
  assert.deepEqual(codes.status(1, id), { status: 'used', deviceId: 42 })

  at(3 * minute - 1)
  assert.deepEqual(codes.status(1, id), { status: 'used', deviceId: 42 })
  at(3 * minute)
  assert.deepEqual(codes.status(1, id), { status: 'expired', deviceId: null })
})

test('a pending code reads expired once it runs out', () => {
  const { codes, at } = setup()
  const { id } = codes.create(1)
  at(3 * minute)
  assert.deepEqual(codes.status(1, id), { status: 'expired', deviceId: null })
})

test('an unknown id and another user\'s code read expired', () => {
  const { codes } = setup()
  const { id } = codes.create(1)
  assert.equal(codes.status(1, 'not-an-id').status, 'expired')
  assert.equal(codes.status(2, id).status, 'expired')
})

test('recording a device for an unredeemed or unknown code changes nothing', () => {
  const { codes } = setup()
  const { id } = codes.create(1)
  codes.recordDevice(id, 5)
  codes.recordDevice('not-an-id', 5)
  assert.deepEqual(codes.status(1, id), { status: 'pending', deviceId: null })
})

test('a used code does not redeem again after it expires, and a user can make a new one', () => {
  const { codes, at } = setup()
  const first = codes.create(1)
  codes.redeem(first.code)
  at(3 * minute)
  assert.equal(codes.redeem(first.code), undefined)
  const second = codes.create(1)
  assert.equal(codes.status(1, second.id).status, 'pending')
  assert.equal(codes.status(1, first.id).status, 'expired')
})
