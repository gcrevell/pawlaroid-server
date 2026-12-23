import { Button, Wordmark } from '@satellite-nebula/preact'
import { LayoutDashboard, LogOut, Menu, Settings, X } from 'lucide-preact'
import type { TargetedFocusEvent, TargetedKeyboardEvent } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { Paw } from './paw.tsx'

function PageLinks() {
  const { pathname } = location
  const inSettings = pathname === '/settings' || pathname.startsWith('/settings/')
  return (
    <>
      <a class="top-bar-link" href="/dashboard" aria-current={pathname === '/dashboard' ? 'page' : undefined}><LayoutDashboard size={18} />Dashboard</a>
      <a class="top-bar-link" href="/settings" aria-current={inSettings ? 'page' : undefined}><Settings size={18} />Settings</a>
    </>
  )
}

function SignOutLink() {
  return <a class="top-bar-link top-bar-sign-out" href="/auth/logout"><LogOut size={18} />Sign out</a>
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
      <nav class="top-bar-main" aria-label="Main">
        <PageLinks />
      </nav>
      <nav class="top-bar-actions" aria-label="Account">
        <SignOutLink />
      </nav>
      <div class="top-bar-menu" onKeyDown={closeOnEscape} onFocusOut={closeOnFocusOutside} ref={menu}>
        <Button variant="tertiary" color="neutral" icon={open ? X : Menu} aria-label="Menu" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} />
        {open && (
          <nav class="top-bar-panel" id={panelId} aria-label="Main">
            <PageLinks />
            <SignOutLink />
          </nav>
        )}
      </div>
    </header>
  )
}
