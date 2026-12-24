import { SettingsPage } from '../components/settings-page.tsx'
import { useSettings } from './use-settings.ts'

export function BackupSettingsPage() {
  const { state, retry } = useSettings()

  return <SettingsPage state={state} retry={retry} loadingLabel="Loading your settings" failedTitle="Couldn't load your settings">{null}</SettingsPage>
}
