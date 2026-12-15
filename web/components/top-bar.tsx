import { Button, Wordmark } from '@satellite-nebula/preact'
import type { TargetedFocusEvent, TargetedKeyboardEvent } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { Icon } from './icon.tsx'
import { Paw } from './paw.tsx'

function AccountLinks({ block = false }) {
  return (
    <>
      <Button variant="tertiary" color="neutral" icon={Icon.Settings} block={block} href="/">Settings</Button>
      <Button variant="tertiary" icon={Icon.SignOut} block={block} href="/auth/logout">Sign out</Button>
    </>
  )
}

export function TopBar() {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const panelId = useId()

  function close({ returnFocus = false } = {}) {
    setOpen(false)
    if (returnFocus) menu.current?.querySelector('button')?.focus()
  }

  function closeOnEscape(event: TargetedKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) close({ returnFocus: true })
  }

  function closeOnFocusOutside(event: TargetedFocusEvent<HTMLDivElement>) {
    if (event.relatedTarget !== null && !event.currentTarget.contains(event.relatedTarget as Node)) close()
  }

  useEffect(() => {
    if (!open) return
    function closeOnPointerOutside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', closeOnPointerOutside)
    return () => document.removeEventListener('pointerdown', closeOnPointerOutside)
  }, [open])

  return (
    <header class="top-bar">
      <a class="top-bar-home" href="/dashboard">
        <Wordmark name="Pawlaroid" glyph={Paw} />
      </a>
      <nav class="top-bar-actions" aria-label="Account">
        <AccountLinks />
      </nav>
      <div class="top-bar-menu" onKeyDown={closeOnEscape} onFocusOut={closeOnFocusOutside} ref={menu}>
        <Button variant="tertiary" color="neutral" icon={open ? Icon.Close : Icon.Menu} aria-label="Menu" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} />
        {open && (
          <nav class="top-bar-panel" id={panelId} aria-label="Account">
            <AccountLinks block />
          </nav>
        )}
      </div>
    </header>
  )
}
