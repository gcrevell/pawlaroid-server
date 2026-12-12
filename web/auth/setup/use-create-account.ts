import { useState } from 'preact/hooks'
import { signedInPath } from '../login/use-sign-in.ts'

export interface CreateAccountError {
  message: string
  field: 'code' | 'confirm' | null
}

async function postSetup(code: string, username: string, password: string): Promise<CreateAccountError | null> {
  try {
    const response = await fetch('/api/v1/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, username, password }),
    })
    if (response.ok) return null
    const body = await response.json().catch(() => ({})) as { error?: string }
    return {
      message: body.error ?? "Pawlaroid couldn't create your account. Try again.",
      field: response.status === 403 ? 'code' : null,
    }
  } catch {
    return { message: "Couldn't reach Pawlaroid. Check your connection and try again.", field: null }
  }
}

export function useCreateAccount() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<CreateAccountError | null>(null)

  async function createAccount(code: string, username: string, password: string, confirm: string) {
    if (password !== confirm) return setError({ message: "The passwords don't match.", field: 'confirm' })
    setError(null)
    setBusy(true)
    const failure = await postSetup(code, username, password)
    if (failure === null) return location.assign(signedInPath)
    setError(failure)
    setBusy(false)
  }

  return { busy, error, createAccount }
}
