import type { ComponentChildren } from 'preact'

interface SettingsSectionProps {
  id: string
  name: string
  description: string
  children: ComponentChildren
}

export function SettingsSection({ id, name, description, children }: SettingsSectionProps) {
  return (
    <section class="settings-section" aria-labelledby={`${id}-title`}>
      <div class="settings-section-head">
        <h2 id={`${id}-title`}>{name}</h2>
        <p class="settings-section-description">{description}</p>
      </div>
      <dl class="settings-rows">{children}</dl>
    </section>
  )
}

interface SettingsRowProps {
  name: string
  description?: string
  children: ComponentChildren
}

export function SettingsRow({ name, description, children }: SettingsRowProps) {
  return (
    <div class="settings-row">
      <dt class="settings-row-name">
        {name}
        {description && <p class="settings-row-description">{description}</p>}
      </dt>
      <dd class="settings-row-value">{children}</dd>
    </div>
  )
}
