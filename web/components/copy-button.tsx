import { useEffect, useRef, useState } from 'preact/hooks'
import { Button } from './button.tsx'
import { Icon } from './icon.tsx'

export interface CopyButtonProps {
  text: string
  label: string
  look: 'icon' | 'outlined'
  disabled?: boolean
}

const copiedForMs = 2000

async function copyText(text: string, textarea: HTMLTextAreaElement) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    try {
      return document.execCommand('copy')
    } catch {
      return false
    }
  }
}

export function CopyButton({ text, label, look, disabled }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const [byHand, setByHand] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!byHand) return
    textarea.current?.focus()
    textarea.current?.select()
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
  const icon = <Glyph />
  return (
    <span class="copy">
      {look === 'icon' ? (
        <button type="button" class="icon-button" aria-label={label} disabled={disabled} onClick={() => void copy()}>{icon}</button>
      ) : (
        <Button variant="secondary" type="button" aria-label={label} disabled={disabled} onClick={() => void copy()}>
          {icon}
          {copied ? 'Copied' : label}
        </Button>
      )}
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
