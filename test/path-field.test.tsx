import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { beforeEach, mock, test } from 'node:test'
import { fireEvent, render, screen } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { PathField } from '../web/backup-settings/path-field.tsx'

const submit = mock.fn((event: Event) => { event.preventDefault() })

function Form() {
  const [path, setPath] = useState('{USER_ID}/{MM}')
  return (
    <form onSubmit={submit}>
      <span id="name">Path</span>
      <PathField path={path} setPath={setPath} readOnly={false} aria-labelledby="name" aria-describedby="" aria-invalid={false} />
    </form>
  )
}

beforeEach(() => {
  submit.mock.resetCalls()
  render(<Form />)
})

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Path' })
const ink = () => document.querySelector('.path-ink')!

test('the text is drawn again with only the known variables in color', () => {
  fireEvent.input(field(), { target: { value: '{USER_NAME}/Trip {YEAR}/{DD}' } })
  assert.equal(ink().textContent, '{USER_NAME}/Trip {YEAR}/{DD}')
  assert.deepEqual([...ink().querySelectorAll('.path-variable')].map((variable) => variable.textContent), ['{USER_NAME}', '{DD}'])
})

test('Enter submits the form, but not while an input method is composing', () => {
  fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })
  fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 })
  assert.equal(submit.mock.callCount(), 0)
  assert.equal(fireEvent.keyDown(field(), { key: 'Enter' }), false)
  assert.equal(submit.mock.callCount(), 1)
})

test('a paste with line breaks goes in without them, in a way the browser can undo', () => {
  const inserted = mock.fn()
  Object.defineProperty(document, 'execCommand', { value: inserted, configurable: true })
  try {
    const paste = (pasted: string) => fireEvent.paste(field(), { clipboardData: { getData: () => pasted } })
    assert.deepEqual([paste('a/b'), paste('a\r\n/b\n')], [true, false])
    assert.deepEqual(inserted.mock.calls.map((call) => call.arguments as unknown[]), [['insertText', false, 'a/b']])
  } finally {
    Reflect.deleteProperty(document, 'execCommand')
  }
})

test('a dropped line break is left out, and the cursor stays after the dropped text', () => {
  field().value = 'a\n/b\n/{MM}'
  field().setSelectionRange(5, 5)
  fireEvent.input(field())
  assert.deepEqual([field().value, field().selectionStart, field().selectionEnd, ink().textContent], ['a/b/{MM}', 3, 3, 'a/b/{MM}'])
})
