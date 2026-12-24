import { Tabs } from '@satellite-nebula/preact'

const links = [
  { href: '/settings', name: 'General' },
  { href: '/settings/backup-settings', name: 'Backup settings' },
]

export function SettingsTabs() {
  return <Tabs label="Settings pages" links={links} current={location.pathname} />
}
