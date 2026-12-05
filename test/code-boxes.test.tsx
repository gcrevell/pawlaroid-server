import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render } from '@testing-library/preact'
import { CodeBoxes } from '../web/devices/code-boxes.tsx'

const code = '7KQ2-M9XD-PL4R'

function show(props: { code: string | null, expired: boolean }) {
  const { container } = render(<CodeBoxes {...props} />)
  const boxes = [...container.querySelectorAll('.code-box')]
  return { boxes, copy: container.querySelector('.visually-hidden') }
}

test('CodeBoxes shows each group of the code in its own box, hidden from screen readers', () => {
  const { boxes } = show({ code, expired: false })
  assert.deepEqual(boxes.map((box) => box.textContent), ['7KQ2', 'M9XD', 'PL4R'])
  assert.ok(boxes.every((box) => box.getAttribute('aria-hidden') === 'true'))
})

test('CodeBoxes reads the code out a character at a time, with a comma between groups', () => {
  const { boxes, copy } = show({ code, expired: false })
  assert.equal(copy?.textContent, '7 K Q 2, M 9 X D, P L 4 R')
  assert.equal(copy?.getAttribute('aria-hidden'), null)
  assert.equal(boxes.some((box) => box.contains(copy)), false)
})

test('CodeBoxes starts the hidden copy with "Expired code: " once the code is expired', () => {
  const { copy } = show({ code, expired: true })
  assert.equal(copy?.textContent, 'Expired code: 7 K Q 2, M 9 X D, P L 4 R')
})

test('CodeBoxes strikes the code through once it is expired, and not before', () => {
  const expired = show({ code, expired: true })
  assert.ok(expired.boxes.every((box) => box.classList.contains('code-box--expired')))
  const live = show({ code, expired: false })
  assert.ok(live.boxes.every((box) => !box.classList.contains('code-box--expired')))
})

test('CodeBoxes shows three boxes of dots and no hidden copy while the code is null', () => {
  const { boxes, copy } = show({ code: null, expired: false })
  assert.deepEqual(boxes.map((box) => box.textContent), ['····', '····', '····'])
  assert.ok(boxes.every((box) => box.getAttribute('aria-hidden') === 'true'))
  assert.equal(copy, null)
})

test('CodeBoxes looks the same with a null code whether or not expired is set', () => {
  const waiting = render(<CodeBoxes code={null} expired={false} />).container.innerHTML
  const expired = render(<CodeBoxes code={null} expired />).container.innerHTML
  assert.equal(expired, waiting)
  assert.equal(expired.includes('code-box--expired'), false)
})
