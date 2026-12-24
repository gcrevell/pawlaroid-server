import { Alert, Button, Spinner } from '@satellite-nebula/preact'
import { useRef } from 'preact/hooks'
import { getInfo, getMe } from '../api/client.ts'
import { SettingsTabs } from '../components/settings-tabs.tsx'
import { TopBar } from '../components/top-bar.tsx'
import { useLoad } from '../components/use-load.ts'
import { Connection, type ConnectionProps } from './connection.tsx'

export function GeneralPage() {
  const { state, retry } = useLoad(loadConnection)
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
          {state.status === 'loading' && <div class="settings-loading"><Spinner label="Loading your server and account" size="large" /></div>}
          {state.status === 'failed' && <Alert variant="error" announce={false} title="Couldn't load your server and account" message={state.error} />}
        </div>
        {state.status === 'ready' && <Connection version={state.version} username={state.username} />}
        {state.status === 'failed' && <div class="settings-load-failed"><Button variant="secondary" onClick={tryAgain}>Try again</Button></div>}
      </main>
    </>
  )
}

async function loadConnection(signal: AbortSignal): Promise<ConnectionProps> {
  const [{ version }, { username }] = await Promise.all([getInfo(signal), getMe(signal)])
  return { version, username }
}
