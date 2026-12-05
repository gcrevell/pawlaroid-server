import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from './icon.tsx'

export interface CopyButtonProps {
  text: string
  label: string
  look: 'icon' | 'outlined'
  disabled?: boolean
}

const copiedForMs = 2000

function selectAll(textarea: HTMLTextAreaElement, options?: FocusOptions) {
  textarea.focus(options)
  textarea.setSelectionRange(0, textarea.value.length)
}

function copyFromTextarea(textarea: HTMLTextAreaElement) {
  const previous = document.activeElement
  selectAll(textarea, { preventScroll: true })
  let done: boolean
  try {
    done = document.execCommand('copy')
  } catch {
    done = false
  }
  if (done) {
    textarea.blur()
    if (previous instanceof HTMLElement && previous !== textarea) previous.focus({ preventScroll: true })
  }
  return done
}

async function copyText(text: string, textarea: HTMLTextAreaElement) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return copyFromTextarea(textarea)
  }
}

export function CopyButton({ text, label, look, disabled }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const [byHand, setByHand] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (byHand && textarea.current !== null) selectAll(textarea.current)
  }, [byHand])

  async function copy() {
    if (textarea.current === null) return
    const done = await copyText(text, textarea.current)
    setCopied(done)
    setByHand(!done)
    clearTimeout(timer.current)
    if (done) timer.current = setTimeout(() => setCopied(false), copiedForMs)
  }

  const Glyph = copied ? Icon.Check : Icon.Copy
  return (
    <span class="copy">
      <button
        type="button"
        class={look === 'icon' ? 'icon-button' : 'icon-button icon-button--bordered'}
        aria-label={label}
        disabled={disabled}
        onClick={() => void copy()}
      >
        <Glyph />
      </button>
      <span class="visually-hidden" role="status">{copied ? 'Copied' : ''}</span>
      <textarea
        ref={textarea}
        class={byHand ? 'input copy-by-hand' : 'copy-fallback'}
        readOnly
        rows={1}
        value={text}
        aria-label={label}
        aria-hidden={byHand ? undefined : 'true'}
        tabIndex={byHand ? undefined : -1}
      />
    </span>
  )
}
