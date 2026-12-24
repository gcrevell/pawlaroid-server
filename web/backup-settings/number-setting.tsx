import { TextField } from '@satellite-nebula/preact'
import { useState } from 'preact/hooks'
import type { SettingOfType, SettingValue } from '../api/types.ts'
import { ChangeableSetting, SettingForm, type Editing } from './changeable-setting.tsx'
import { checkNumber, rangeOf, shownNumber, typedNumber, unitOf } from './number-rules.ts'
import type { SaveStatus } from './use-settings.ts'

interface NumberSettingProps {
  setting: SettingOfType<'number'>
  disabledReason?: string
  status?: SaveStatus
  save: (value: SettingValue) => void
}

export function NumberSetting({ setting, disabledReason, status, save }: NumberSettingProps) {
  return (
    <ChangeableSetting setting={setting} disabledReason={disabledReason} status={status} shown={<span class="setting-number">{shownNumber(setting)}</span>}>
      {(editing) => <NumberField setting={setting} editing={editing} save={save} />}
    </ChangeableSetting>
  )
}

interface NumberFieldProps {
  setting: SettingOfType<'number'>
  editing: Editing
  save: (value: SettingValue) => void
}

function NumberField({ setting, editing, save }: NumberFieldProps) {
  const [text, setText] = useState(typedNumber(setting))
  const checked = text === typedNumber(setting) ? { value: setting.value } : checkNumber(setting, text)
  const problem = 'problem' in checked ? checked.problem : undefined
  const error = problem ?? editing.failure
  const canSave = 'value' in checked && checked.value !== setting.value
  const { key, name, description } = setting

  return (
    <SettingForm name={name} editing={editing} canSave={canSave} save={() => 'value' in checked && save(checked.value)}>
      <div class="setting-field">
        <TextField
          label={name}
          aria-labelledby={`${key}-name`}
          aria-describedby={`${description ? `${key}-description ` : ''}${key}-note`}
          aria-invalid={problem !== undefined}
          inputMode="numeric"
          autocomplete="off"
          readOnly={editing.saving}
          value={text}
          onInput={(event) => setText(event.currentTarget.value)}
        />
        <span class="setting-unit">{unitOf(setting).name}</span>
      </div>
      <div id={`${key}-note`}>
        <p class="setting-error" role="alert">{error}</p>
        {!error && <p class="setting-hint">{rangeOf(setting)}</p>}
      </div>
    </SettingForm>
  )
}
