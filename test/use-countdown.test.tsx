import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, render } from '@testing-library/preact'
import { useCountdown } from '../web/devices/use-countdown.ts'

// Date.now is stubbed rather than mocked with mock.timers, so a test can move the clock without firing
// the ticks it skipped, as a hidden tab does. setTime followed by tick fires every interval that was missed.
let now = 0
let renders = 0

beforeEach(() => {
  now = 1_000_000
  renders = 0
  mock.method(Date, 'now', () => now)
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
})

function Countdown({ deadline }: { deadline: number | null }) {
  renders++
  const seconds = useCountdown(deadline)
  return <p>{seconds === null ? 'none' : seconds}</p>
}

function renderCountdown(deadline: number | null) {
  const { container, rerender } = render(<Countdown deadline={deadline} />)
  return {
    text: () => container.textContent,
    rerender: (next: number | null) => rerender(<Countdown deadline={next} />),
  }
}

async function tick() {
  await act(() => { mock.timers.tick(1000) })
}

test('useCountdown shows the seconds left on each tick', async () => {
  const countdown = renderCountdown(now + 180_000)
  assert.equal(countdown.text(), '180')
  for (const left of ['179', '178', '177']) {
    now += 1000
    await tick()
    assert.equal(countdown.text(), left)
  }
})

test('useCountdown rounds up, so it reads 0 only once the deadline has passed', async () => {
  const deadline = now + 2500
  const countdown = renderCountdown(deadline)
  assert.equal(countdown.text(), '3')
  now = deadline - 1500
  await tick()
  assert.equal(countdown.text(), '2')
  now = deadline - 1
  await tick()
  assert.equal(countdown.text(), '1')
  now = deadline
  await tick()
  assert.equal(countdown.text(), '0')
})

test('useCountdown works the seconds out from the clock when it jumps ahead, as in a hidden tab', async () => {
  const countdown = renderCountdown(now + 180_000)
  now += 1000
  await tick()
  assert.equal(countdown.text(), '179')
  now += 61_000
  await tick()
  assert.equal(countdown.text(), '118')
})

test('useCountdown stays at 0 once the deadline has passed, and never goes below it', async () => {
  const countdown = renderCountdown(now + 2000)
  now += 2000
  await tick()
  assert.equal(countdown.text(), '0')
  now += 1000
  await tick()
  assert.equal(countdown.text(), '0')
  now += 60_000
  await tick()
  assert.equal(countdown.text(), '0')
})

test('useCountdown returns null without a deadline, and runs no timer', async () => {
  const countdown = renderCountdown(null)
  assert.equal(countdown.text(), 'none')
  const rendersBefore = renders
  now += 5000
  await act(() => { mock.timers.tick(5000) })
  assert.equal(countdown.text(), 'none')
  assert.equal(renders, rendersBefore)
})

test('useCountdown returns null once the deadline is taken away, and stops its timer', async () => {
  const countdown = renderCountdown(now + 180_000)
  now += 1000
  await tick()
  assert.equal(countdown.text(), '179')
  countdown.rerender(null)
  assert.equal(countdown.text(), 'none')
  const rendersBefore = renders
  now += 5000
  await act(() => { mock.timers.tick(5000) })
  assert.equal(countdown.text(), 'none')
  assert.equal(renders, rendersBefore)
})

test('useCountdown starts its timer when a deadline arrives, and renders again once a second', async () => {
  const countdown = renderCountdown(null)
  countdown.rerender(now + 3000)
  assert.equal(countdown.text(), '3')
  const rendersBefore = renders
  now += 999
  await act(() => { mock.timers.tick(999) })
  assert.equal(renders, rendersBefore)
  now += 1
  await act(() => { mock.timers.tick(1) })
  assert.equal(renders, rendersBefore + 1)
  assert.equal(countdown.text(), '2')
})

test('useCountdown shows a new deadline\'s seconds as soon as it arrives, before any tick', () => {
  const countdown = renderCountdown(now + 180_000)
  assert.equal(countdown.text(), '180')
  countdown.rerender(now + 60_000)
  assert.equal(countdown.text(), '60')
})
