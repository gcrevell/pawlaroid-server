import { SettingsPage } from '../components/settings-page.tsx'
import { SettingsSection } from '../components/settings-section.tsx'
import { Setting } from './setting.tsx'
import { useSettings } from './use-settings.ts'

export function BackupSettingsPage() {
  const { state, retry } = useSettings()
  const sections = state.status === 'ready'
    ? state.settings.flatMap((group) => group.sections).filter((section) => state.isAdmin || !section.adminOnly)
    : []

  return (
    <SettingsPage state={state} retry={retry} loadingLabel="Loading your settings" failedTitle="Couldn't load your settings">
      {sections.map(({ id, name, description, settings }) => (
        <SettingsSection key={id} id={id} name={name} description={description}>
          {settings.map((setting) => <Setting key={setting.key} setting={setting} />)}
        </SettingsSection>
      ))}
    </SettingsPage>
  )
}
