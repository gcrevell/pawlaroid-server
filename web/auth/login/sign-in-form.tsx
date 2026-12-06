import type { TargetedSubmitEvent } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { Alert } from '../../components/alert.tsx'
import { Button } from '../../components/button.tsx'
import { TextField } from '../../components/text-field.tsx'
import { useSignIn } from './use-sign-in.ts'

export function SignInForm() {
  const { busy, error, signIn } = useSignIn()
  const password = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    if (error !== null && !busy) password.current?.select()
  }, [error, busy])

  function submit(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void signIn(form.get('username') as string, form.get('password') as string)
  }

  return (
    <form class="stack sign-in-form" method="post" onSubmit={submit}>
      <TextField label="Username" name="username" autocomplete="username" disableAutocapitalize disableAutocorrect disableSpellcheck required disabled={busy} />
      <TextField label="Password" name="password" type="password" autocomplete="current-password" required disabled={busy} aria-invalid={error !== null} ref={password} />
      <Alert variant="error" message={error} />
      <Button variant="primary" block type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  )
}
