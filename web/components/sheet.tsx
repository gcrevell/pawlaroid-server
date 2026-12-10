import type { ComponentChildren } from 'preact'
import { useId, useLayoutEffect, useRef } from 'preact/hooks'
import { Button } from './button.tsx'
import { Icon } from './icon.tsx'

export interface SheetProps {
  open: boolean
  title: string
  onClose: () => void
  footer?: ComponentChildren
  children: ComponentChildren
}

export function Sheet({ open, title, onClose, footer, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pressedBackdrop = useRef(false)

  useLayoutEffect(() => {
    if (dialog.current === null) return
    if (open && !dialog.current.open) dialog.current.showModal()
    if (!open && dialog.current.open) dialog.current.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      class="modal popover"
      aria-labelledby={titleId}
      onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) onClose()
        pressedBackdrop.current = false
      }}
      onClose={() => { if (open) onClose() }}
    >
      <div class="popover-inner">
        <div class="popover-head">
          <h2 class="modal-title" id={titleId}>{title}</h2>
          <Button type="button" variant="tertiary" color="neutral" icon={Icon.Close} aria-label="Close" onClick={() => onClose()} />
        </div>
        <div class="popover-body">{children}</div>
        {footer !== undefined && <div class="popover-foot">{footer}</div>}
      </div>
    </dialog>
  )
}
