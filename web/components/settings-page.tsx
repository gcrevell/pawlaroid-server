import { Alert, Button, Spinner } from '@satellite-nebula/preact'
import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { SettingsTabs } from './settings-tabs.tsx'
import { TopBar } from './top-bar.tsx'
import type { LoadState } from './use-load.ts'

interface SettingsPageProps {
  state: LoadState<object>
  retry: () => void
  loadingLabel: string
  failedTitle: string
  children: ComponentChildren
}

export function SettingsPage({ state, retry, loadingLabel, failedTitle, children }: SettingsPageProps) {
  const title = useRef<HTMLHeadingElement>(null)

  function tryAgain() {
    retry()
    title.current?.focus()
  }

  return (
    <>
      <TopBar />
      <main class="settings-page">
        <h1 ref={title} tabIndex={-1}>Settings</h1>
        <SettingsTabs />
        <div class="settings-status" aria-live="polite">
          {state.status === 'loading' && <div class="settings-loading"><Spinner label={loadingLabel} size="large" /></div>}
          {state.status === 'failed' && <Alert variant="error" announce={false} title={failedTitle} message={state.error} />}
        </div>
        {state.status === 'ready' && children}
        {state.status === 'failed' && <div class="settings-load-failed"><Button variant="secondary" onClick={tryAgain}>Try again</Button></div>}
      </main>
    </>
  )
}
