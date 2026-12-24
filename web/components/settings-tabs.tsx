import { Tabs } from '@satellite-nebula/preact'

const links = [
  { href: '/settings', name: 'General' },
]

export function SettingsTabs() {
  return <Tabs label="Settings pages" links={links} current={location.pathname} />
}
