import type { TargetedSubmitEvent } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { Alert } from '../../components/alert.tsx'
import { Button } from '../../components/button.tsx'
import { TextField } from '../../components/text-field.tsx'
import { useCreateAccount } from './use-create-account.ts'

export function SetupForm() {
  const { busy, error, createAccount } = useCreateAccount()
  const code = useRef<HTMLInputElement>(null)
  const confirm = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    if (error?.field && !busy) ({ code, confirm })[error.field].current?.select()
  }, [error, busy])

  function submit(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void createAccount(form.get('code') as string, form.get('username') as string, form.get('password') as string, form.get('confirm') as string)
  }

  return (
    <form class="stack setup-form" method="post" onSubmit={submit}>
      <TextField label="Setup code" name="code" autocomplete="one-time-code" disableAutocorrect disableSpellcheck required disabled={busy} aria-invalid={error?.field === 'code'} ref={code} />
      <TextField label="Username" name="username" autocomplete="username" disableAutocapitalize disableAutocorrect disableSpellcheck required disabled={busy} />
      <TextField label="Password" name="password" type="password" autocomplete="new-password" required disabled={busy} />
      <TextField label="Confirm password" name="confirm" type="password" autocomplete="new-password" required disabled={busy} aria-invalid={error?.field === 'confirm'} ref={confirm} />
      <Alert variant="error" message={error?.message ?? null} />
      <Button variant="primary" block type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</Button>
    </form>
  )
}
