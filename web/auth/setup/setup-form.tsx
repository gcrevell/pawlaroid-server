import type { TargetedSubmitEvent } from 'preact'
import { Alert } from '../../components/alert.tsx'
import { Button } from '../../components/button.tsx'
import { TextField } from '../../components/text-field.tsx'

export function SetupForm() {
  function submit(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault()
  }

  return (
    <form class="stack setup-form" method="post" onSubmit={submit}>
      <TextField label="Setup code" name="code" autocomplete="one-time-code" disableAutocorrect disableSpellcheck required />
      <TextField label="Username" name="username" autocomplete="username" disableAutocapitalize disableAutocorrect disableSpellcheck required />
      <TextField label="Password" name="password" type="password" autocomplete="new-password" required />
      <TextField label="Confirm password" name="confirm" type="password" autocomplete="new-password" required />
      <Alert variant="error" message={null} />
      <Button variant="primary" block type="submit">Create account</Button>
    </form>
  )
}
