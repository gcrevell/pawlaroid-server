import { useEffect, useRef, useState } from 'preact/hooks'
import { Button } from './button.tsx'
import { Icon } from './icon.tsx'

export interface CopyButtonProps {
  text: string
  label: string
  look: 'icon' | 'outlined'
  disabled?: boolean
  onCopyFail: () => void
}

const copiedForMs = 2000

function copyFromTextarea(textarea: HTMLTextAreaElement) {
  const previous = document.activeElement
  textarea.focus({ preventScroll: true })
  textarea.setSelectionRange(0, textarea.value.length)
  let done: boolean
  try {
    done = document.execCommand('copy')
  } catch {
    done = false
  }
  textarea.blur()
  if (previous instanceof HTMLElement && previous !== textarea) previous.focus({ preventScroll: true })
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

export function CopyButton({ text, label, look, disabled, onCopyFail }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    if (textarea.current === null) return
    const done = await copyText(text, textarea.current)
    setCopied(done)
    clearTimeout(timer.current)
    if (done) timer.current = setTimeout(() => setCopied(false), copiedForMs)
    else onCopyFail()
  }

  return (
    <span class="copy">
      <Button
        type="button"
        variant={look === 'icon' ? 'tertiary' : 'secondary'}
        color="neutral"
        icon={copied ? Icon.Check : Icon.Copy}
        aria-label={label}
        disabled={disabled}
        onClick={() => void copy()}
      />
      <span class="visually-hidden" role="status">{copied ? 'Copied' : ''}</span>
      <textarea
        ref={textarea}
        class="copy-fallback"
        readOnly
        rows={1}
        value={text}
        aria-hidden="true"
        tabIndex={-1}
      />
    </span>
  )
}
