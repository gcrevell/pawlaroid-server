import { Info } from 'lucide-preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

interface SettingInfoProps {
  name: string
  info: string
}

export function SettingInfo({ name, info }: SettingInfoProps) {
  const [placement, setPlacement] = useState<'below' | 'above' | undefined>(undefined)
  const root = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)
  const open = placement !== undefined

  useLayoutEffect(() => {
    if (!open) return
    const below = bubble.current!.getBoundingClientRect()
    const { top, bottom } = button.current!.getBoundingClientRect()
    const gap = below.top - bottom
    if (below.bottom > innerHeight && top - gap - below.height >= 0) setPlacement('above')
  }, [open])

  useEffect(() => {
    if (!open) return
    // On the document, because Safari doesn't focus a button when it's clicked.
    function closeOutside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setPlacement(undefined)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setPlacement(undefined)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <span class="setting-info" data-placement={placement} ref={root}>
      <button class="setting-info-button" type="button" aria-label={`About ${name}`} aria-expanded={open} onClick={() => setPlacement(open ? undefined : 'below')} ref={button}><Info /></button>
      <span role="status">{open && <span class="setting-info-bubble" ref={bubble}>{info}</span>}</span>
    </span>
  )
}
