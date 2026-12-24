import type { Ref, TargetedClipboardEvent, TargetedKeyboardEvent } from 'preact'
import { pathParts } from './photo-path-rules.ts'

export function ColoredPath({ path }: { path: string }) {
  return <>{pathParts(path).map(({ text, example }) => example === undefined ? text : <span class="path-variable">{text}</span>)}</>
}

interface PathFieldProps {
  path: string
  setPath: (path: string) => void
  ref?: Ref<HTMLTextAreaElement>
  readOnly: boolean
  'aria-labelledby': string
  'aria-describedby': string
  'aria-invalid': boolean
}

/** One line of text that wraps, grows to fit and shows its variables in color. Enter submits the form it's in. */
export function PathField({ path, setPath, ...attributes }: PathFieldProps) {
  return (
    <div class="path-field">
      <div class="path-ink" aria-hidden="true"><ColoredPath path={path} /></div>
      <textarea
        {...attributes}
        class="path-input"
        rows={1}
        autocomplete="off"
        autocapitalize="none"
        autoCorrect="off"
        spellcheck={false}
        value={path}
        onInput={(event) => setPath(withoutLineBreaks(event.currentTarget))}
        onPaste={pasteOnOneLine}
        onKeyDown={submitOnEnter}
      />
    </div>
  )
}

/** Types into the focused field. Deprecated, but the only way that the browser's undo can take back. */
export function insertText(text: string) {
  document.execCommand('insertText', false, text)
}

function submitOnEnter(event: TargetedKeyboardEvent<HTMLTextAreaElement>) {
  // Safari has already ended the composition when its Enter arrives, and marks it only with 229.
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  event.currentTarget.form?.requestSubmit()
}

function pasteOnOneLine(event: TargetedClipboardEvent<HTMLTextAreaElement>) {
  const pasted = event.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(pasted)) return
  event.preventDefault()
  insertText(pasted.replace(/[\r\n]+/g, ''))
}

/** Takes dropped line breaks out of the field, keeping the cursor where it is in the text. */
function withoutLineBreaks(field: HTMLTextAreaElement): string {
  const { value, selectionEnd } = field
  if (value.includes('\n')) {
    const cursor = value.slice(0, selectionEnd).replaceAll('\n', '').length
    field.value = value.replaceAll('\n', '')
    field.setSelectionRange(cursor, cursor)
  }
  return field.value
}
