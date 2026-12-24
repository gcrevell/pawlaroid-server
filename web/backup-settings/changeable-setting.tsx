import { Button } from '@satellite-nebula/preact'
import type { ComponentChildren, TargetedKeyboardEvent, TargetedSubmitEvent } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { SettingResponse } from '../api/types.ts'
import { SettingRow } from './setting-row.tsx'
import type { SaveStatus } from './use-settings.ts'

export interface Editing {
  saving: boolean
  failure?: string
  cancel: () => void
}

interface ChangeableSettingProps {
  setting: SettingResponse
  disabledReason?: string
  status?: SaveStatus
  shown: ComponentChildren
  children: (editing: Editing) => ComponentChildren
}

/** Shows the value with a Change button, which opens `children` in its place until it's saved or canceled. */
export function ChangeableSetting({ setting, disabledReason, status, shown, children }: ChangeableSettingProps) {
  const [view, setView] = useState<{ opened: boolean; seen?: SaveStatus }>({ opened: false })
  const change = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const news = status === view.seen ? undefined : status
  const disabled = disabledReason !== undefined
  const open = view.opened && !disabled && news?.step !== 'saved'
  const failure = news?.step === 'failed' ? news.error : undefined
  const hidesFailure = status?.step === 'failed' && (open || !failure)
  const close = () => setView({ opened: false, seen: status })
  if (view.opened && disabled) close()

  useLayoutEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) change.current?.focus()
    wasOpen.current = open
  }, [open])

  return (
    <SettingRow
      setting={setting}
      description={open ? setting.description : undefined}
      disabledReason={disabledReason}
      status={hidesFailure ? undefined : status}
    >
      {open ? children({ saving: status?.step === 'saving', failure, cancel: close }) : (
        <>
          <span>{shown}</span>
          <Button
            variant="tertiary"
            class="setting-change"
            aria-label={`Change ${setting.name}`}
            disabled={disabled}
            ref={change}
            onClick={() => setView({ opened: true, seen: status })}
          >
            Change
          </Button>
        </>
      )}
    </SettingRow>
  )
}

interface SettingFormProps {
  name: string
  editing: Editing
  canSave: boolean
  save: () => void
  children: ComponentChildren
}

export function SettingForm({ name, editing: { saving, cancel }, canSave, save, children }: SettingFormProps) {
  const form = useRef<HTMLFormElement>(null)

  useLayoutEffect(() => {
    form.current?.querySelector<HTMLElement>('input, textarea')?.focus()
  }, [])

  function submit(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canSave && !saving) save()
  }

  function cancelOnEscape(event: TargetedKeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    cancel()
  }

  return (
    <form class="setting-form" ref={form} onSubmit={submit} onKeyDown={cancelOnEscape}>
      {children}
      <div class="setting-actions">
        <Button variant="tertiary" color="neutral" aria-label={`Cancel changing ${name}`} onClick={cancel}>Cancel</Button>
        <Button variant="primary" type="submit" aria-label={`Save ${name}`} disabled={!canSave && !saving} aria-disabled={saving}>Save</Button>
      </div>
    </form>
  )
}
