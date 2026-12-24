import { getInfo, getMe } from '../api/client.ts'
import { SettingsPage } from '../components/settings-page.tsx'
import { useLoad } from '../components/use-load.ts'
import { Connection, type ConnectionProps } from './connection.tsx'

export function GeneralPage() {
  const { state, retry } = useLoad(loadConnection)

  return (
    <SettingsPage state={state} retry={retry} loadingLabel="Loading your server and account" failedTitle="Couldn't load your server and account">
      {state.status === 'ready' && <Connection version={state.version} username={state.username} />}
    </SettingsPage>
  )
}

async function loadConnection(signal: AbortSignal): Promise<ConnectionProps> {
  const [{ version }, { username }] = await Promise.all([getInfo(signal), getMe(signal)])
  return { version, username }
}
