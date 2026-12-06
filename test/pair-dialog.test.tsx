import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { mock, test } from 'node:test'
import { fireEvent, render, screen, within } from '@testing-library/preact'
import { PairDialog } from '../web/devices/pair-dialog.tsx'

const address = 'http://192.168.1.20:7875'

function renderDialog(props: { address?: string, username?: string } = {}) {
  const onClose = mock.fn<(signedIn: boolean) => void>()
  render(<PairDialog open address={address} username="alex" onClose={onClose} {...props} />)
  const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Pair a device' })
  const steps = within(dialog).getAllByRole('listitem')
  assert.equal(steps.length, 3)
  return { dialog, onClose, steps }
}

test('PairDialog is a dialog labeled Pair a device, with its three steps in a list', () => {
  const { dialog, steps } = renderDialog()
  const list = within(dialog).getByRole('list')
  assert.ok(list.tagName === 'OL')
  assert.equal(list.getAttribute('role'), 'list')
  assert.deepEqual(steps.map((step) => step.querySelector('.step-title')?.textContent), [
    'Install Pupload on the iPhone or iPad',
    'Scan a pairing code',
    'In the app, confirm “Back up to http://192.168.1.20:7875 as alex?”',
  ])
})

test('each step’s mark is hidden, since the list numbers the steps: a check, then 2 and 3', () => {
  const { steps } = renderDialog()
  const marks = steps.map((step) => step.querySelector('.step-mark'))
  assert.deepEqual(marks.map((mark) => mark?.getAttribute('aria-hidden')), ['true', 'true', 'true'])
  assert.deepEqual(marks.map((mark) => mark?.textContent), ['', '2', '3'])
})

test('step 1 is ticked: a check mark, a hidden Done, and the App Store badge as an image', () => {
  const [step] = renderDialog().steps
  assert.ok(step.classList.contains('step--done'))
  assert.ok(step.querySelector('.step-mark svg'))
  assert.ok(within(step).getByText('Without it, the Camera app shows “No usable data found” and nothing to tap.'))
  assert.equal(step.querySelector('.visually-hidden')?.textContent, 'Done')
  assert.ok(step.lastElementChild?.lastElementChild === step.querySelector('.visually-hidden'))
  assert.ok(within(step).getByRole('img', { name: 'Download on the App Store' }))
  assert.equal(within(step).queryAllByRole('link').length, 0)
  assert.equal(step.getAttribute('aria-current'), null)
})

test('step 2 is the current step and holds the Show QR code button', () => {
  const [, step] = renderDialog().steps
  assert.equal(step.getAttribute('aria-current'), 'step')
  assert.ok(step.classList.contains('step--current'))
  assert.ok(within(step).getByRole('button', { name: 'Show QR code' }))
  assert.ok(step.querySelector('.visually-hidden') === null)
})

test('step 3 quotes the whole origin and the username, and is neither current nor ticked', () => {
  const [, , step] = renderDialog().steps
  assert.ok(within(step).getByText('In the app, confirm “Back up to http://192.168.1.20:7875 as alex?”'))
  assert.ok(within(step).getByText('Nothing uploads until you do.'))
  assert.equal(step.getAttribute('aria-current'), null)
  assert.ok(step.querySelector('.visually-hidden') === null)
  assert.ok(!step.classList.contains('step--done'))
})

test('step 3 follows address and username, and keeps an https origin whole', () => {
  const [, , step] = renderDialog({ address: 'https://pupload.example.com', username: 'sam' }).steps
  assert.equal(step.querySelector('.step-title')?.textContent, 'In the app, confirm “Back up to https://pupload.example.com as sam?”')
})

test('exactly one step is current, and only step 1 is ticked', () => {
  const { steps } = renderDialog()
  assert.deepEqual(steps.map((step) => step.getAttribute('aria-current')), [null, 'step', null])
  assert.deepEqual(steps.map((step) => step.querySelector('.visually-hidden') !== null), [true, false, false])
})

test('PairDialog has no footer yet, so no Done button', () => {
  const { dialog } = renderDialog()
  assert.ok(dialog.querySelector('.popover-foot') === null)
  assert.equal(within(dialog).queryAllByRole('button', { name: 'Done' }).length, 0)
})

test('PairDialog calls onClose(false) for ✕, for Escape and for a tap outside', () => {
  const { dialog, onClose } = renderDialog()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false]])
  dialog.close()
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false], [false]])
  fireEvent.pointerDown(dialog)
  fireEvent.click(dialog)
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false], [false], [false]])
})
