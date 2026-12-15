import { Button } from '@satellite-nebula/preact'
import { Icon } from './icon.tsx'
import { Wordmark } from './wordmark.tsx'

export function TopBar() {
  return (
    <header class="top-bar">
      <a class="top-bar-home" href="/">
        <Wordmark />
      </a>
      <nav class="top-bar-actions" aria-label="Account">
        <Button variant="tertiary" color="neutral" icon={Icon.Settings} href="/">Settings</Button>
        <Button variant="tertiary" icon={Icon.SignOut} href="/auth/logout">Sign out</Button>
      </nav>
    </header>
  )
}
