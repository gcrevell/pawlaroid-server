import { Pill } from '@satellite-nebula/preact'

export interface ConnectionProps {
  version: string
  username: string
}

export function Connection({ version, username }: ConnectionProps) {
  return (
    <section class="settings-section" aria-labelledby="connection-title">
      <div class="settings-section-head">
        <h2 id="connection-title">Connection</h2>
        <p class="settings-section-description">Your server and your account.</p>
      </div>
      <dl class="settings-rows">
        <div class="settings-row">
          <dt class="settings-row-name">Server</dt>
          <dd class="connection-value"><code>{location.host}</code><Pill tone="success"><span class="connection-dot" />Connected</Pill></dd>
        </div>
        <div class="settings-row">
          <dt class="settings-row-name">Server version</dt>
          <dd class="connection-value"><span>{version}</span></dd>
        </div>
        <div class="settings-row">
          <dt class="settings-row-name">Account</dt>
          <dd class="connection-value"><span>{username}</span></dd>
        </div>
      </dl>
    </section>
  )
}
