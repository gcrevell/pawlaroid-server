import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render } from '@testing-library/preact'
import { Icon } from '../web/components/icon.tsx'
import { TimeLeft } from '../web/devices/time-left.tsx'

for (const [secondsLeft, text] of [[167, '2:47 left'], [180, '3:00 left'], [60, '1:00 left'], [59, '0:59 left'], [5, '0:05 left'], [0, '0:00 left']] as const) {
  test(`TimeLeft shows ${secondsLeft} seconds as ${text}`, () => {
    const { container } = render(<TimeLeft secondsLeft={secondsLeft} expired={false} />)
    assert.equal(container.textContent, text)
    assert.equal(container.querySelector('.pill')?.textContent, text)
  })
}

for (const [secondsLeft, tone] of [[180, 'accent'], [31, 'accent'], [30, 'warning'], [5, 'warning'], [0, 'warning']] as const) {
  test(`TimeLeft with ${secondsLeft} seconds left is in the ${tone} tone`, () => {
    const { container } = render(<TimeLeft secondsLeft={secondsLeft} expired={false} />)
    assert.ok(container.querySelector('.pill')?.classList.contains(`pill--${tone}`))
  })
}

for (const secondsLeft of [100, 0, null]) {
  test(`TimeLeft that has expired, with ${secondsLeft} seconds left, says Expired in a warning pill`, () => {
    const { container } = render(<TimeLeft secondsLeft={secondsLeft} expired />)
    const pill = container.querySelector('.pill')
    assert.ok(pill?.classList.contains('pill--warning'))
    assert.equal(pill?.textContent, 'Expired')
    assert.equal(container.textContent?.includes('left'), false)
  })
}

test('TimeLeft shows nothing but an empty element, hidden from screen readers, while secondsLeft is null', () => {
  const { container } = render(<TimeLeft secondsLeft={null} expired={false} />)
  assert.equal(container.textContent, '')
  assert.ok(container.querySelector('.pill') === null)
  assert.ok(container.querySelector('svg') === null)
  const empty = container.querySelector('.time-left-empty')
  assert.equal(empty?.tagName, 'SPAN')
  assert.equal(empty?.childNodes.length, 0)
  assert.equal(empty?.getAttribute('aria-hidden'), 'true')
  assert.equal(container.children.length, 1)
})

for (const [name, secondsLeft, expired] of [['live', 167, false], ['warning', 12, false], ['expired', null, true]] as const) {
  test(`the ${name} TimeLeft draws the time-left icon in its pill, hidden from screen readers`, () => {
    const { container } = render(<TimeLeft secondsLeft={secondsLeft} expired={expired} />)
    const pill = container.querySelector('.pill')
    const icon = pill?.querySelector('svg')
    assert.ok(pill?.firstChild === icon)
    assert.equal(icon?.outerHTML, render(<Icon.TimeLeft class="pill-icon" />).container.innerHTML)
    assert.equal(icon?.getAttribute('aria-hidden'), 'true')
  })
}

for (const [name, secondsLeft, expired] of [['live', 167, false], ['warning', 12, false], ['expired', null, true], ['null', null, false]] as const) {
  test(`the ${name} TimeLeft has no role and no live region`, () => {
    const { container } = render(<TimeLeft secondsLeft={secondsLeft} expired={expired} />)
    assert.ok(container.querySelector('[role], [aria-live]') === null)
  })
}
