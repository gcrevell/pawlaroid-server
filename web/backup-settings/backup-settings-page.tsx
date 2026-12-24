import { SettingsPage } from '../components/settings-page.tsx'
import { SettingsSection } from '../components/settings-section.tsx'
import { disabledReason } from './disabled-reason.ts'
import { Setting } from './setting.tsx'
import { useSettings } from './use-settings.ts'

export function BackupSettingsPage() {
  const { state, statuses, save, retry } = useSettings()
  const allSections = state.status === 'ready' ? state.sections : []
  const sections = state.status === 'ready'
    ? state.sections.filter((section) => state.isAdmin || !section.adminOnly)
    : []

  return (
    <SettingsPage state={state} retry={retry} loadingLabel="Loading your settings" failedTitle="Couldn't load your settings">
      {sections.map(({ id, name, description, settings }) => (
        <SettingsSection key={id} id={id} name={name} description={description}>
          {settings.map((setting) => (
            <Setting
              key={setting.key}
              setting={setting}
              disabledReason={disabledReason(setting, allSections)}
              status={statuses[setting.key]}
              save={(value) => save(setting.key, value)}
            />
          ))}
        </SettingsSection>
      ))}
    </SettingsPage>
  )
}
