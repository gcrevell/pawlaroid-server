import { Pill } from '@satellite-nebula/preact'
import { SettingsRow, SettingsSection } from '../components/settings-section.tsx'

export interface ConnectionProps {
  version: string
  username: string
}

export function Connection({ version, username }: ConnectionProps) {
  return (
    <SettingsSection id="connection" name="Connection" description="Your server and your account.">
      <SettingsRow name="Server"><code>{location.host}</code><Pill tone="success"><span class="connection-dot" />Connected</Pill></SettingsRow>
      <SettingsRow name="Server version"><span>{version}</span></SettingsRow>
      <SettingsRow name="Account"><span>{username}</span></SettingsRow>
    </SettingsSection>
  )
}
