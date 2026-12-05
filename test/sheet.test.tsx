import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, mock, test } from 'node:test'
import { fireEvent, render, screen } from '@testing-library/preact'
import { Sheet } from '../web/components/sheet.tsx'

afterEach(() => mock.restoreAll())

function renderSheet(open: boolean, props: { footer?: string } = {}) {
  const onClose = mock.fn()
  const sheet = (open: boolean) => <Sheet open={open} title="Pair a device" onClose={onClose} {...props}>Steps</Sheet>
  const view = render(sheet(open))
  const dialog = view.container.querySelector('dialog')
  assert.ok(dialog)
  return { dialog, onClose, rerender: (open: boolean) => view.rerender(sheet(open)) }
}

test('a Sheet opens as a modal dialog when open turns true, and closes when it turns false', () => {
  const showModal = mock.method(HTMLDialogElement.prototype, 'showModal')
  const { dialog, rerender } = renderSheet(false)
  assert.equal(dialog.open, false)
  assert.equal(showModal.mock.callCount(), 0)
  rerender(true)
  assert.equal(showModal.mock.callCount(), 1)
  assert.equal(dialog.open, true)
  rerender(false)
  assert.equal(dialog.open, false)
})

test('a Sheet rendered open opens as a modal dialog straight away', () => {
  const showModal = mock.method(HTMLDialogElement.prototype, 'showModal')
  const { dialog } = renderSheet(true)
  assert.equal(showModal.mock.callCount(), 1)
  assert.equal(dialog.open, true)
})

test('a Sheet is labeled by its title, an h2', () => {
  const { dialog } = renderSheet(true)
  const heading = screen.getByRole('heading', { level: 2, name: 'Pair a device' })
  assert.equal(dialog.getAttribute('aria-labelledby'), heading.id)
  assert.ok(heading.id)
  assert.ok(screen.getByRole('dialog', { name: 'Pair a device' }) === dialog)
})

test('a Sheet shows its children in the body and its footer only when it has one', () => {
  const { dialog } = renderSheet(true)
  assert.equal(dialog.querySelector('.popover-body')?.textContent, 'Steps')
  assert.equal(dialog.querySelector('.popover-foot'), null)
  render(<Sheet open title="With footer" onClose={() => {}} footer="Done">Steps</Sheet>)
  assert.equal(document.querySelector('.popover-foot')?.textContent, 'Done')
})

test('a Sheet calls onClose once when ✕ is pressed, and not again when open turns false', () => {
  const { dialog, onClose, rerender } = renderSheet(true)
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  assert.equal(onClose.mock.callCount(), 1)
  rerender(false)
  assert.equal(dialog.open, false)
  assert.equal(onClose.mock.callCount(), 1)
})

test('a Sheet calls onClose once when the dialog closes itself, as it does on Escape', () => {
  const { dialog, onClose, rerender } = renderSheet(true)
  dialog.close()
  assert.equal(onClose.mock.callCount(), 1)
  rerender(false)
  assert.equal(onClose.mock.callCount(), 1)
})

test('a Sheet calls onClose once for a click on the backdrop, and not for a click inside it', () => {
  const { dialog, onClose, rerender } = renderSheet(true)
  fireEvent.pointerDown(screen.getByText('Steps'))
  fireEvent.click(screen.getByText('Steps'))
  assert.equal(onClose.mock.callCount(), 0)
  fireEvent.pointerDown(dialog)
  fireEvent.click(dialog)
  assert.equal(onClose.mock.callCount(), 1)
  rerender(false)
  assert.equal(onClose.mock.callCount(), 1)
})

test('a Sheet stays open when a press starts inside it and ends on the backdrop', () => {
  const { dialog, onClose } = renderSheet(true)
  fireEvent.pointerDown(screen.getByText('Steps'))
  fireEvent.click(dialog)
  assert.equal(onClose.mock.callCount(), 0)
  assert.equal(dialog.open, true)
})
