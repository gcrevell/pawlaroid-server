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

test('a CopyButton copies its text with navigator.clipboard', async () => {
  const copied: string[] = []
  stubClipboard((text) => { copied.push(text); return Promise.resolve() })
  stubExecCommand(() => assert.fail('the fallback was used'))
  render(<CopyButton text="7KQ2-M9XD-PL4R" label="Copy code" look="icon" />)
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.deepEqual(copied, ['7KQ2-M9XD-PL4R'])
})

test('a CopyButton without navigator.clipboard copies with execCommand from a hidden textarea', async () => {
  stubClipboard(undefined)
  const copies: { command: string, selected: string }[] = []
  const { container } = render(<CopyButton text="http://192.168.1.20:7875" label="Copy address" look="icon" />)
  const textarea = container.querySelector('textarea')
  assert.ok(textarea)
  stubExecCommand((command) => { copies.push({ command, selected: selectedText(textarea) }); return true })
  await click(screen.getByRole('button', { name: 'Copy address' }))
  assert.deepEqual(copies, [{ command: 'copy', selected: 'http://192.168.1.20:7875' }])
  assert.equal(textarea.className, 'copy-fallback')
  assert.equal(textarea.readOnly, true)
  assert.equal(textarea.getAttribute('aria-hidden'), 'true')
})

test('a CopyButton falls back to execCommand when navigator.clipboard refuses', async () => {
  stubClipboard(() => Promise.reject(new Error('denied')))
  const commands: string[] = []
  stubExecCommand((command) => { commands.push(command); return true })
  render(<CopyButton text="PL4R" label="Copy code" look="icon" />)
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.deepEqual(commands, ['copy'])
  assert.equal(screen.getByRole('status').textContent, 'Copied')
})

test('a CopyButton whose copying fails shows its textarea, read-only, with the text selected', async () => {
  stubClipboard(undefined)
  stubExecCommand(() => false)
  const { container } = render(<CopyButton text="7KQ2-M9XD-PL4R" label="Copy code" look="outlined" />)
  await click(screen.getByRole('button', { name: 'Copy code' }))
  const textarea = container.querySelector('textarea')
  assert.ok(textarea)
  assert.equal(textarea.className, 'input copy-by-hand')
  assert.equal(textarea.readOnly, true)
  assert.equal(textarea.hasAttribute('aria-hidden'), false)
  assert.equal(selectedText(textarea), '7KQ2-M9XD-PL4R')
  assert.equal(document.activeElement, textarea)
  assert.equal(screen.getByRole('status').textContent, '')
  assert.equal(screen.getByRole('button', { name: 'Copy code' }).textContent, 'Copy code')
})

test('a CopyButton shows a tick and says Copied for 2 seconds', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  stubClipboard(() => Promise.resolve())
  render(<CopyButton text="PL4R" label="Copy code" look="outlined" />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  const iconHtml = (Glyph: typeof Icon.Copy) => render(<Glyph />).container.innerHTML
  assert.equal(button.firstElementChild?.outerHTML, iconHtml(Icon.Copy))
  assert.equal(button.textContent, 'Copy code')

  await click(button)
  assert.equal(button.firstElementChild?.outerHTML, iconHtml(Icon.Check))
  assert.equal(button.textContent, 'Copied')

  await act(() => { mock.timers.tick(1999) })
  assert.equal(button.textContent, 'Copied')
  await act(() => { mock.timers.tick(1) })
  assert.equal(button.firstElementChild?.outerHTML, iconHtml(Icon.Copy))
  assert.equal(button.textContent, 'Copy code')
})

test('a CopyButton in the icon look swaps its icon for a tick for 2 seconds', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  stubClipboard(() => Promise.resolve())
  render(<CopyButton text="PL4R" label="Copy code" look="icon" />)
  const button = screen.getByRole('button', { name: 'Copy code' })
  const before = button.innerHTML
  await click(button)
  assert.equal(button.innerHTML, render(<Icon.Check />).container.innerHTML)
  await act(() => { mock.timers.tick(2000) })
  assert.equal(button.innerHTML, before)
})

test('a CopyButton says Copied in a polite live region that is there before the copy', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  stubClipboard(() => Promise.resolve())
  render(<CopyButton text="PL4R" label="Copy code" look="icon" />)
  const region = screen.getByRole('status')
  assert.equal(region.textContent, '')
  await click(screen.getByRole('button', { name: 'Copy code' }))
  assert.equal(screen.getByRole('status'), region)
  assert.equal(region.textContent, 'Copied')
  await act(() => { mock.timers.tick(2000) })
  assert.equal(region.textContent, '')
})

test('a CopyButton in the icon look is an icon button named by its label', () => {
  render(<CopyButton text="x" label="Copy address" look="icon" />)
  const button = screen.getByRole('button', { name: 'Copy address' })
  assert.equal(button.className, 'icon-button')
  assert.equal(button.textContent, '')
})

test('a CopyButton in the outlined look is a secondary Button with the icon before its words, and can be disabled', () => {
  render(<CopyButton text="x" label="Copy code" look="outlined" disabled />)
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Copy code' })
  assert.equal(button.className, 'button button--secondary')
  assert.equal(button.firstElementChild?.tagName, 'svg')
  assert.equal(button.textContent, 'Copy code')
  assert.equal(button.disabled, true)
})
