import { Wordmark } from '@satellite-nebula/preact'
import { render } from 'preact'
import { Paw } from '../components/paw.tsx'
import { ThemePicker } from '../components/theme-picker.tsx'
import { SetupForm } from './setup/setup-form.tsx'

function SetupPage() {
  return (
    <>
      <div class="corner">
        <ThemePicker />
      </div>
      <main class="auth-card">
        <div class="auth-head">
          <Wordmark name="Pawlaroid" glyph={Paw} />
          <h1>Create your account</h1>
        </div>
        <div class="stack">
          <p class="auth-message">Pawlaroid has no accounts yet. The first one is its owner and an admin. Use the setup code from Pawlaroid's log.</p>
          <SetupForm />
        </div>
      </main>
    </>
  )
}

render(<SetupPage />, document.body)
