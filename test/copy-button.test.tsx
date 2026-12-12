import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { CopyButton } from '../web/components/copy-button.tsx'
import { Icon } from '../web/components/icon.tsx'

afterEach(() => {
  mock.timers.reset()
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
})

function stubClipboard(writeText?: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: writeText && { writeText }, configurable: true })
}

function stubExecCommand(run: (command: string) => boolean) {
  Object.defineProperty(document, 'execCommand', { value: run, configurable: true })
}

async function click(button: HTMLElement) {
  fireEvent.click(button)
  await act(() => Promise.resolve())
}

function selectedText(textarea: HTMLTextAreaElement) {
  return textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)
}

function iconHtml(name: 'copy' | 'check') {
  const Glyph = name === 'copy' ? Icon.Copy : Icon.Check
  return render(<Glyph />).container.innerHTML
}

test('a CopyButton copies its text with navigator.clipboard', async () => {
  const copied: string[] = []
  const commands: string[] = []
  const onCopyFail = mock.fn()
  stubClipboard((text) => { copied.push(text); return Promise.resolve() })
  stubExecCommand((command) => { commands.push(command); return true })
  render(<CopyButton text="7KQ2-M9XD-PL4R" label="Copy code" look="icon" onCopyFail={onCopyFail} />)
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.deepEqual(copied, ['7KQ2-M9XD-PL4R'])
  assert.deepEqual(commands, [])
  assert.equal(onCopyFail.mock.callCount(), 0)
})

test('a CopyButton without navigator.clipboard copies with execCommand from a hidden textarea', async () => {
  stubClipboard(undefined)
  const copies: { command: string, selected: string }[] = []
  const onCopyFail = mock.fn()
  const { container } = render(<CopyButton text="http://192.168.1.20:7875" label="Copy address" look="icon" onCopyFail={onCopyFail} />)
  const textarea = container.querySelector('textarea')
  assert.ok(textarea)
  stubExecCommand((command) => { copies.push({ command, selected: selectedText(textarea) }); return true })
  await click(screen.getByRole('button', { name: 'Copy address' }))
  assert.deepEqual(copies, [{ command: 'copy', selected: 'http://192.168.1.20:7875' }])
  assert.equal(textarea.className, 'copy-fallback')
  assert.equal(textarea.readOnly, true)
  assert.equal(textarea.getAttribute('aria-hidden'), 'true')
  assert.equal(onCopyFail.mock.callCount(), 0)
})

test('a CopyButton gives focus back to the button after copying with execCommand', async () => {
  stubClipboard(undefined)
  stubExecCommand(() => true)
  render(<CopyButton text="PL4R" label="Copy code" look="outlined" onCopyFail={mock.fn()} />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  button.focus()
  await click(button)
  assert.ok(document.activeElement === button)
})

test('a CopyButton falls back to execCommand when navigator.clipboard refuses', async () => {
  const calls: string[] = []
  const onCopyFail = mock.fn()
  stubClipboard(() => { calls.push('writeText'); return Promise.reject(new Error('denied')) })
  stubExecCommand((command) => { calls.push(command); return true })
  render(<CopyButton text="PL4R" label="Copy code" look="icon" onCopyFail={onCopyFail} />)
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.deepEqual(calls, ['writeText', 'copy'])
  assert.equal(screen.getByRole('status').textContent, 'Copied')
  assert.equal(onCopyFail.mock.callCount(), 0)
})

test('a CopyButton whose copying fails calls onCopyFail once, with focus back on the button', async () => {
  stubClipboard(undefined)
  stubExecCommand(() => false)
  const focusedWhenCalled: Element[] = []
  const onCopyFail = mock.fn(() => { focusedWhenCalled.push(document.activeElement as Element) })
  const { container } = render(<CopyButton text="7KQ2-M9XD-PL4R" label="Copy code" look="outlined" onCopyFail={onCopyFail} />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  button.focus()
  await click(button)
  assert.equal(onCopyFail.mock.callCount(), 1)
  assert.deepEqual(focusedWhenCalled, [button])
  assert.ok(document.activeElement === button)
  assert.equal(container.querySelector('textarea')?.className, 'copy-fallback')
  assert.equal(screen.getByRole('status').textContent, '')
  assert.equal(button.innerHTML, iconHtml('copy'))
})

test('a CopyButton whose execCommand throws calls onCopyFail', async () => {
  stubClipboard(undefined)
  stubExecCommand(() => { throw new Error('not allowed') })
  const onCopyFail = mock.fn()
  render(<CopyButton text="PL4R" label="Copy code" look="icon" onCopyFail={onCopyFail} />)
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.equal(onCopyFail.mock.callCount(), 1)
})

for (const look of ['icon', 'outlined'] as const) {
  test(`a CopyButton in the ${look} look shows a tick for 2 seconds`, async () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    stubClipboard(() => Promise.resolve())
    render(<CopyButton text="PL4R" label="Copy code" look={look} onCopyFail={mock.fn()} />)
    const button = screen.getByRole('button', { name: 'Copy code' })
    assert.equal(button.innerHTML, iconHtml('copy'))
    await click(button)
    assert.equal(button.innerHTML, iconHtml('check'))
    await act(() => { mock.timers.tick(1999) })
    assert.equal(button.innerHTML, iconHtml('check'))
    await act(() => { mock.timers.tick(1) })
    assert.equal(button.innerHTML, iconHtml('copy'))
  })
}

test('a CopyButton copied again starts its 2 seconds over', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  stubClipboard(() => Promise.resolve())
  render(<CopyButton text="PL4R" label="Copy code" look="icon" onCopyFail={mock.fn()} />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  await click(button)
  await act(() => { mock.timers.tick(1500) })
  await click(button)
  await act(() => { mock.timers.tick(1999) })
  assert.equal(button.innerHTML, iconHtml('check'))
  await act(() => { mock.timers.tick(1) })
  assert.equal(button.innerHTML, iconHtml('copy'))
})

test('a CopyButton that copied, then fails, drops the tick and calls onCopyFail', async () => {
  stubClipboard(undefined)
  const results = [true, false]
  stubExecCommand(() => results.shift() ?? false)
  const onCopyFail = mock.fn()
  render(<CopyButton text="PL4R" label="Copy code" look="icon" onCopyFail={onCopyFail} />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  await click(button)
  assert.equal(button.innerHTML, iconHtml('check'))
  assert.equal(onCopyFail.mock.callCount(), 0)
  await click(button)
  assert.equal(button.innerHTML, iconHtml('copy'))
  assert.equal(screen.getByRole('status').textContent, '')
  assert.equal(onCopyFail.mock.callCount(), 1)
})

test('a CopyButton that failed, then copies, shows its tick and does not call onCopyFail again', async () => {
  stubClipboard(undefined)
  const results = [false, true]
  stubExecCommand(() => results.shift() ?? false)
  const onCopyFail = mock.fn()
  render(<CopyButton text="PL4R" label="Copy code" look="icon" onCopyFail={onCopyFail} />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  await click(button)
  assert.equal(onCopyFail.mock.callCount(), 1)
  await click(button)
  assert.equal(onCopyFail.mock.callCount(), 1)
  assert.equal(button.innerHTML, iconHtml('check'))
})

test('a CopyButton says Copied in a polite live region that is there before the copy', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  stubClipboard(() => Promise.resolve())
  render(<CopyButton text="PL4R" label="Copy code" look="icon" onCopyFail={mock.fn()} />)
  const region = screen.getByRole('status')
  assert.equal(region.textContent, '')
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.ok(screen.getByRole('status') === region)
  assert.equal(region.textContent, 'Copied')
  await act(() => { mock.timers.tick(2000) })
  assert.equal(region.textContent, '')
})

test('a CopyButton in the icon look is a bare icon button named by its label', () => {
  render(<CopyButton text="x" label="Copy address" look="icon" onCopyFail={mock.fn()} />)
  const button = screen.getByRole('button', { name: 'Copy address' })
  for (const name of ['button', 'button--tertiary', 'button--neutral', 'button--icon']) {
    assert.ok(button.classList.contains(name), `${name} is on the button`)
  }
  assert.equal(button.textContent, '')
})

test('a CopyButton in the outlined look is a bordered icon button, and can be disabled', () => {
  render(<CopyButton text="x" label="Copy code" look="outlined" disabled onCopyFail={mock.fn()} />)
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Copy code' })
  for (const name of ['button', 'button--secondary', 'button--neutral', 'button--icon']) {
    assert.ok(button.classList.contains(name), `${name} is on the button`)
  }
  assert.equal(button.textContent, '')
  assert.equal(button.disabled, true)
})
