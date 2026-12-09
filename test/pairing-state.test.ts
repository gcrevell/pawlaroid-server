import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import type { PairingCode, PairingCodeStatus } from '../web/api/types.ts'
import { pairingReducer, startState } from '../web/devices/pairing-state.ts'
import type { PairingAction, PairingState } from '../web/devices/pairing-state.ts'

const code: PairingCode = { id: 'code-1', code: '7KQ2-M9XD-PL4R', expiresAt: '2026-11-28T18:03:00.000Z' }
const device = { id: 5, name: 'Alex’s iPhone' }
const making: PairingState = { step: 'making' }
const problem = 'Pawlaroid had a problem. Try again.'
const failed: PairingState = { step: 'failed', error: problem }
const live: PairingState = { step: 'live', code, deadline: 1_000_000 }
const expired: PairingState = { step: 'expired', code }
const signedIn: PairingState = { step: 'signed-in', device }

const pending: PairingCodeStatus = { status: 'pending', device: null }
const used: PairingCodeStatus = { status: 'used', device }
const ranOut: PairingCodeStatus = { status: 'expired', device: null }

const allStates = [startState, making, failed, live, expired, signedIn]

function checked(status: PairingCodeStatus, id = code.id): PairingAction {
  return { type: 'checked', id, status }
}

function checkedAtZero(status: PairingCodeStatus | null, id = code.id): PairingAction {
  return { type: 'checked-at-zero', id, status }
}

test('Show QR code takes Start to Making a code', () => {
  assert.deepEqual(pairingReducer(startState, { type: 'make-code' }), making)
})

test('the code arriving takes Making a code to Live, with its deadline', () => {
  assert.deepEqual(pairingReducer(making, { type: 'code-made', code, deadline: 1_000_000 }), live)
})

test('making the code failing takes Making a code to Failed, with the message', () => {
  assert.deepEqual(pairingReducer(making, { type: 'code-failed', error: problem }), failed)
})

test('Try again takes Failed to Making a code', () => {
  assert.deepEqual(pairingReducer(failed, { type: 'make-code' }), making)
})

test('New code takes Expired to Making a code', () => {
  assert.deepEqual(pairingReducer(expired, { type: 'make-code' }), making)
})

test('a check saying pending leaves Live as it is', () => {
  assert.ok(pairingReducer(live, checked(pending)) === live)
})

test('a check saying used takes Live to Signed in, with the status\'s device', () => {
  assert.deepEqual(pairingReducer(live, checked(used)), signedIn)
})

test('a check saying used with no device takes Live to Signed in with a null device', () => {
  assert.deepEqual(pairingReducer(live, checked({ status: 'used', device: null })), { step: 'signed-in', device: null })
})

test('a check saying expired takes Live to Expired, keeping the code', () => {
  assert.deepEqual(pairingReducer(live, checked(ranOut)), expired)
})

test('the check at 0 saying used takes Live to Signed in', () => {
  assert.deepEqual(pairingReducer(live, checkedAtZero(used)), signedIn)
})

test('the check at 0 saying pending, expired or failing takes Live to Expired', () => {
  for (const status of [pending, ranOut, null]) {
    assert.deepEqual(pairingReducer(live, checkedAtZero(status)), expired)
  }
})

test('closing takes every state to Start', () => {
  for (const state of allStates) {
    assert.deepEqual(pairingReducer(state, { type: 'close' }), startState)
  }
})

test('a status for any id but the current code\'s changes nothing, at 0 or not', () => {
  for (const status of [pending, used, ranOut]) {
    assert.ok(pairingReducer(live, checked(status, 'code-0')) === live)
    assert.ok(pairingReducer(live, checkedAtZero(status, 'code-0')) === live)
  }
  assert.ok(pairingReducer(live, checkedAtZero(null, 'code-0')) === live)
})

test('a status changes nothing unless the state is Live', () => {
  for (const state of allStates.filter((s) => s.step !== 'live')) {
    for (const status of [pending, used, ranOut]) {
      assert.ok(pairingReducer(state, checked(status)) === state)
      assert.ok(pairingReducer(state, checkedAtZero(status)) === state)
    }
    assert.ok(pairingReducer(state, checkedAtZero(null)) === state)
  }
})

test('a code arriving, or its failure, changes nothing unless the state is Making a code', () => {
  for (const state of allStates.filter((s) => s.step !== 'making')) {
    assert.ok(pairingReducer(state, { type: 'code-made', code, deadline: 2_000_000 }) === state)
    assert.ok(pairingReducer(state, { type: 'code-failed', error: 'late' }) === state)
  }
})

test('making a code changes nothing from Making a code, Live or Signed in', () => {
  for (const state of [making, live, signedIn]) {
    assert.ok(pairingReducer(state, { type: 'make-code' }) === state)
  }
})

test('nothing but closing leaves Signed in', () => {
  const actions: PairingAction[] = [
    { type: 'make-code' },
    { type: 'code-made', code, deadline: 2_000_000 },
    { type: 'code-failed', error: 'late' },
    checked(pending),
    checked(used),
    checked(ranOut),
    checkedAtZero(used),
    checkedAtZero(ranOut),
    checkedAtZero(null),
  ]
  for (const action of actions) {
    assert.ok(pairingReducer(signedIn, action) === signedIn)
  }
  assert.deepEqual(pairingReducer(signedIn, { type: 'close' }), startState)
})
