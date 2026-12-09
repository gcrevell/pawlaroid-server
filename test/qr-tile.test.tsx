import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { mock, test } from 'node:test'
import { fireEvent, render, screen } from '@testing-library/preact'
import type { PairingState } from '../web/devices/pairing-state.ts'
import { QrCode } from '../web/devices/qr-code.tsx'
import { QrTile } from '../web/devices/qr-tile.tsx'

const address = 'http://192.168.1.20:7875'
const code = { id: 'c1', code: '7KQ2-M9XD-PL4R', expiresAt: '2026-12-05T12:03:00.000Z' }
const live: PairingState = { step: 'live', code, deadline: 0 }
const making: PairingState = { step: 'making' }

function tile(state: PairingState, secondsLeft: number | null) {
  return <QrTile state={state} address={address} secondsLeft={secondsLeft} onTryAgain={mock.fn()} onNewCode={mock.fn()} />
}

function region(container: Element) {
  return container.querySelector('[role="status"]')
}

test('the making tile holds a spinner with its label, on a sunken tile, and no QR', () => {
  const { container } = render(tile(making, null))
  assert.ok(container.querySelector('.qr-tile')?.classList.contains('qr-tile--sunken'))
  assert.ok(container.querySelector('.spinner--lg') !== null)
  assert.equal(container.querySelector('.labeled-spinner')?.textContent, 'Making a code…')
  assert.ok(container.querySelector('svg.qr-code') === null)
})

test('the live tile draws the QR named "QR code to pair the Pawlaroid app", on a white tile with no spinner', () => {
  const { container } = render(tile(live, 180))
  assert.equal(screen.getByRole('img', { name: 'QR code to pair the Pawlaroid app' }).tagName.toLowerCase(), 'svg')
  assert.equal(container.querySelector('.qr-tile')?.classList.contains('qr-tile--sunken'), false)
  assert.ok(container.querySelector('.spinner') === null)
})

test('the live QR encodes the pawlaroid:// link built from the address and the code', () => {
  const { container } = render(tile(live, 180))
  const link = 'pawlaroid://pair?server=http%3A%2F%2F192.168.1.20%3A7875&code=7KQ2-M9XD-PL4R'
  const expected = render(<QrCode text={link} label="QR code to pair the Pawlaroid app" />)
  assert.equal(container.querySelector('svg')?.outerHTML, expected.container.querySelector('svg')?.outerHTML)
})

test('the tile can take focus from a script but not from the Tab key', () => {
  for (const [state, secondsLeft] of [[making, null], [live, 180], [{ step: 'failed', error: 'x' }, null], [{ step: 'expired', code }, null]] as const) {
    const { container } = render(tile(state, secondsLeft))
    assert.equal(container.querySelector('.qr-tile')?.getAttribute('tabindex'), '-1')
  }
})

test('the live region is a polite status element, hidden from sight', () => {
  const { container } = render(tile(making, null))
  const status = region(container)
  assert.equal(status?.getAttribute('aria-live'), 'polite')
  assert.ok(status?.classList.contains('visually-hidden'))
})

test('the live region says Making a code while making, with the spinner hidden from screen readers', () => {
  const { container } = render(tile(making, null))
  assert.equal(region(container)?.textContent, 'Making a code')
  assert.equal(container.querySelector('.qr-making')?.getAttribute('aria-hidden'), 'true')
})

test('the same live region element, just before the tile, changes from Making a code to Code ready, 3 minutes left', () => {
  const { container, rerender } = render(tile(making, null))
  const before = region(container)
  assert.ok(before?.nextElementSibling === container.querySelector('.qr-tile'))
  rerender(tile(live, 180))
  assert.ok(region(container) === before)
  assert.ok(before?.nextElementSibling === container.querySelector('.qr-tile'))
  assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left')
})

test('the live text stays the same from 179 seconds left down to 61, so it is not read out again at 2 minutes', () => {
  const { container, rerender } = render(tile(making, null))
  rerender(tile(live, 180))
  for (const secondsLeft of [179, 150, 121, 120, 119, 90, 62, 61]) {
    rerender(tile(live, secondsLeft))
    assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left', `at ${secondsLeft} seconds left`)
  }
})

test('the live text keeps the minutes from when the code went live, not from the seconds left on a later render', () => {
  const { container, rerender } = render(tile(making, null))
  rerender(tile(live, 179))
  rerender(tile(live, 100))
  assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left')
})

test('the live region says 1 minute left at 60 seconds and 30 seconds left at 30, and not before', () => {
  const { container, rerender } = render(tile(live, 180))
  rerender(tile(live, 61))
  assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left')
  rerender(tile(live, 60))
  assert.equal(region(container)?.textContent, '1 minute left')
  rerender(tile(live, 31))
  assert.equal(region(container)?.textContent, '1 minute left')
  rerender(tile(live, 30))
  assert.equal(region(container)?.textContent, '30 seconds left')
  rerender(tile(live, 1))
  assert.equal(region(container)?.textContent, '30 seconds left')
})

test('the live region changes text only at the moments it should, across a whole code', () => {
  const { container, rerender } = render(tile(making, null))
  const heard: string[] = []
  for (let secondsLeft = 180; secondsLeft >= 0; secondsLeft--) {
    rerender(tile(live, secondsLeft))
    const text = region(container)?.textContent ?? ''
    if (heard.at(-1) !== text) heard.push(text)
  }
  assert.deepEqual(heard, ['Code ready, 3 minutes left', '1 minute left', '30 seconds left'])
})

test('a new code takes its minutes from its own first seconds left', () => {
  const { container, rerender } = render(tile(live, 180))
  rerender(tile({ step: 'live', code: { ...code, id: 'c2' }, deadline: 0 }, 120))
  assert.equal(region(container)?.textContent, 'Code ready, 2 minutes left')
})

test('a live tile with no seconds left says Code ready until they are known, then holds what it last said', () => {
  const { container, rerender } = render(tile(live, null))
  assert.equal(region(container)?.textContent, 'Code ready')
  rerender(tile(live, 180))
  assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left')
  rerender(tile(live, null))
  assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left')
  rerender(tile(live, 25))
  rerender(tile(live, null))
  assert.equal(region(container)?.textContent, '30 seconds left')
})

const unreached = "Couldn't reach Pawlaroid. Check your connection and try again."
const reason = '.qr-status p:not(.qr-status-title)'
const failed: PairingState = { step: 'failed', error: unreached }

test('the failed tile is a sunken tile with a warning triangle, the title, the message and Try again, and no QR or spinner', () => {
  const { container } = render(tile(failed, null))
  const failedTile = container.querySelector('.qr-tile')
  assert.ok(failedTile?.classList.contains('qr-tile--sunken'))
  assert.ok(failedTile?.querySelector('svg.qr-status-icon'))
  assert.equal(failedTile?.querySelector('.qr-status-title')?.textContent, "Couldn't make a code")
  assert.equal(failedTile?.querySelector(reason)?.textContent, unreached)
  assert.ok(screen.getByRole('button', { name: 'Try again' }).querySelector('svg'))
  assert.ok(container.querySelector('svg.qr-code') === null)
  assert.ok(container.querySelector('.spinner') === null)
})

test('the failed tile shows whatever message it is given, as text', () => {
  const { container } = render(tile({ step: 'failed', error: 'Pairing is <b>off</b>.' }, null))
  assert.equal(container.querySelector(reason)?.textContent, 'Pairing is <b>off</b>.')
  assert.ok(container.querySelector('.qr-status b') === null)
})

test('Try again calls onTryAgain once, and nothing else', () => {
  const onTryAgain = mock.fn()
  const onNewCode = mock.fn()
  render(<QrTile state={failed} address={address} secondsLeft={null} onTryAgain={onTryAgain} onNewCode={onNewCode} />)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  assert.equal(onTryAgain.mock.callCount(), 1)
  assert.equal(onNewCode.mock.callCount(), 0)
})

test('the live region says Couldn’t make a code, then the message, and no role="alert" is added', () => {
  const { container } = render(tile(failed, null))
  assert.equal(region(container)?.textContent, `Couldn't make a code. ${unreached}`)
  assert.equal(container.querySelectorAll('[role="alert"], [aria-live]').length, 1)
})

test('the visible title and message are hidden from screen readers so they are not read twice, but Try again is not', () => {
  const { container } = render(tile(failed, null))
  assert.equal(container.querySelector('.qr-status-title')?.getAttribute('aria-hidden'), 'true')
  assert.equal(container.querySelector(reason)?.getAttribute('aria-hidden'), 'true')
  assert.ok(screen.getByRole('button', { name: 'Try again' }))
  assert.equal(container.querySelector('.qr-status')?.getAttribute('aria-hidden'), null)
})

test('the tile and the live region stay the same elements from Making a code to Failed and back to Making a code', () => {
  const { container, rerender } = render(tile(making, null))
  const before = container.querySelector('.qr-tile')
  const status = region(container)
  rerender(tile(failed, null))
  assert.ok(container.querySelector('.qr-tile') === before)
  assert.ok(region(container) === status)
  rerender(tile(making, null))
  assert.ok(container.querySelector('.qr-tile') === before)
  assert.equal(region(container)?.textContent, 'Making a code')
})

test('a new message is said again, and the failed words clear when the code is made', () => {
  const { container, rerender } = render(tile(failed, null))
  rerender(tile({ step: 'failed', error: 'Pawlaroid had a problem. Try again.' }, null))
  assert.equal(region(container)?.textContent, "Couldn't make a code. Pawlaroid had a problem. Try again.")
  rerender(tile(live, 180))
  assert.equal(region(container)?.textContent, 'Code ready, 3 minutes left')
})

const expired: PairingState = { step: 'expired', code }

test('the expired tile is a sunken tile with the crumbled QR of the code, hidden from screen readers, Codes last 3 minutes. and New code', () => {
  const { container } = render(tile(expired, 0))
  assert.equal(screen.queryAllByRole('img').length, 0)
  const expiredTile = container.querySelector('.qr-tile')
  assert.ok(expiredTile?.classList.contains('qr-tile--sunken'))
  const crumbled = expiredTile?.querySelector('svg.qr-code--crumbled')
  const full = render(tile(live, 180)).container.querySelector('svg.qr-code')
  assert.equal(crumbled?.querySelectorAll('circle').length, full?.querySelectorAll('circle').length)
  assert.equal(crumbled?.getAttribute('viewBox'), full?.getAttribute('viewBox'))
  assert.ok(crumbled?.nextElementSibling === expiredTile?.querySelector('.qr-status'))
  assert.equal(expiredTile?.querySelector('.qr-status p')?.textContent, 'Codes last 3 minutes.')
  assert.ok(screen.getByRole('button', { name: 'New code' }).querySelector('svg'))
  assert.ok(container.querySelector('.spinner') === null)
})

test('New code calls onNewCode once, and nothing else', () => {
  const onTryAgain = mock.fn()
  const onNewCode = mock.fn()
  render(<QrTile state={expired} address={address} secondsLeft={0} onTryAgain={onTryAgain} onNewCode={onNewCode} />)
  fireEvent.click(screen.getByRole('button', { name: 'New code' }))
  assert.equal(onNewCode.mock.callCount(), 1)
  assert.equal(onTryAgain.mock.callCount(), 0)
})

test('the same live region changes to Code expired once, with no role="alert", and stays the same on later renders', () => {
  const { container, rerender } = render(tile(live, 180))
  const before = region(container)
  const heard: string[] = []
  for (const state of [live, live, expired, expired, expired]) {
    rerender(tile(state, state === live ? 1 : 0))
    const text = region(container)?.textContent ?? ''
    if (heard.at(-1) !== text) heard.push(text)
  }
  assert.deepEqual(heard, ['30 seconds left', 'Code expired'])
  assert.ok(region(container) === before)
  assert.equal(container.querySelectorAll('[role="alert"], [aria-live]').length, 1)
})

test('the tile stays the same element from Live to Expired and to Making a code, so focus on it is kept', () => {
  const { container, rerender } = render(tile(live, 1))
  const before = container.querySelector('.qr-tile')
  rerender(tile(expired, 0))
  assert.ok(container.querySelector('.qr-tile') === before)
  rerender(tile(making, null))
  assert.ok(container.querySelector('.qr-tile') === before)
  assert.equal(region(container)?.textContent, 'Making a code')
})

test('the tile draws nothing for the start step but the empty live region', () => {
  const { container } = render(tile({ step: 'start' }, null))
  assert.ok(container.querySelector('.qr-tile') === null)
  assert.equal(container.children.length, 1)
  assert.equal(region(container)?.textContent, '')
})

for (const device of [null, { id: 6, name: 'Alex’s iPhone' }]) {
  test(`with no live code before it, the tile draws nothing for the signed-in step, with ${device === null ? 'no device' : 'a named device'}, but the live region saying Signed in`, () => {
    const { container } = render(tile({ step: 'signed-in', device }, null))
    assert.ok(container.querySelector('.qr-tile') === null)
    assert.equal(container.children.length, 1)
    assert.equal(region(container)?.textContent, 'Signed in')
    assert.equal(region(container)?.getAttribute('aria-live'), 'polite')
    assert.equal(region(container)?.getAttribute('role'), 'status')
  })
}

const signedIn: PairingState = { step: 'signed-in', device: null }

test('the live region says Signed in in the same element Live had', () => {
  const { container, rerender } = render(tile(live, 100))
  const before = region(container)
  rerender(tile(signedIn, null))
  assert.ok(region(container) === before)
  assert.equal(before?.textContent, 'Signed in')
})

test('in Signed in the tile keeps the live QR, the same svg and the same dots, hidden from screen readers with no role or label, in a white tile that CSS hides', () => {
  const { container, rerender } = render(tile(live, 100))
  const liveTile = container.querySelector('.qr-tile')
  const svg = container.querySelector('svg.qr-code')
  const dots = svg?.innerHTML
  rerender(tile(signedIn, null))
  assert.ok(container.querySelector('.qr-tile') === liveTile)
  assert.ok(container.querySelector('svg.qr-code') === svg)
  assert.equal(svg?.innerHTML, dots)
  assert.ok(svg?.classList.contains('qr-code--signed-in'))
  assert.equal(svg?.getAttribute('aria-hidden'), 'true')
  assert.equal(svg?.getAttribute('role'), null)
  assert.equal(svg?.getAttribute('aria-label'), null)
  assert.equal(screen.queryAllByRole('img').length, 0)
  assert.ok(liveTile?.classList.contains('qr-tile--signed-in'))
  assert.equal(liveTile?.classList.contains('qr-tile--sunken'), false)
  assert.equal(liveTile?.hasAttribute('inert'), true)
})

test('in Signed in the tile holds a tick, hidden from screen readers', () => {
  const { container, rerender } = render(tile(live, 100))
  assert.ok(container.querySelector('.qr-tick') === null)
  rerender(tile(signedIn, null))
  const tick = container.querySelector('.qr-tile > svg.qr-tick')
  assert.ok(tick !== null)
  assert.equal(tick?.getAttribute('aria-hidden'), 'true')
  assert.equal(tick?.querySelectorAll('path').length, 1)
})

test('after Signed in, going back to start draws no tile, and a new code is a live QR with its label and no tick', () => {
  const { container, rerender } = render(tile(live, 100))
  rerender(tile(signedIn, null))
  rerender(tile({ step: 'start' }, null))
  assert.ok(container.querySelector('.qr-tile') === null)
  assert.equal(container.children.length, 1)
  rerender(tile(making, null))
  assert.ok(container.querySelector('.qr-tile')?.classList.contains('qr-tile--sunken'))
  assert.equal(container.querySelector('.qr-tile')?.classList.contains('qr-tile--signed-in'), false)
  rerender(tile(live, 180))
  assert.ok(screen.getByRole('img', { name: 'QR code to pair the Pawlaroid app' }))
  assert.ok(container.querySelector('.qr-code--signed-in') === null)
  assert.ok(container.querySelector('.qr-tick') === null)
})

test('Signed in keeps the QR of the last live code, not an earlier one', () => {
  const { container, rerender } = render(tile(live, 100))
  const first = container.querySelector('svg.qr-code')?.innerHTML
  for (const state of [expired, making, { step: 'live', code: { ...code, id: 'c2', code: 'AAAA-BBBB-CCCC' }, deadline: 0 }] as PairingState[]) rerender(tile(state, 100))
  const latest = container.querySelector('svg.qr-code')?.innerHTML
  rerender(tile(signedIn, null))
  assert.ok(latest !== first)
  assert.equal(container.querySelector('svg.qr-code--signed-in')?.innerHTML, latest)
})

test('the live region is in the page, empty, from the start step, and is the same element when the code is made and goes live', () => {
  const { container, rerender } = render(tile({ step: 'start' }, null))
  const before = region(container)
  assert.ok(before !== null)
  assert.equal(before.getAttribute('aria-live'), 'polite')
  rerender(tile(making, null))
  assert.ok(region(container) === before)
  assert.equal(before.textContent, 'Making a code')
  rerender(tile(live, 180))
  assert.ok(region(container) === before)
})
