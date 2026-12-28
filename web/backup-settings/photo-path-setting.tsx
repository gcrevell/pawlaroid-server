import { Alert } from '@satellite-nebula/preact'
import { useRef, useState } from 'preact/hooks'
import type { SettingOfType, SettingValue } from '../api/types.ts'
import { ChangeableSetting, SettingForm, type Editing } from './changeable-setting.tsx'
import { ColoredPath, PathField } from './path-field.tsx'
import { pathExample, pathProblem, pathVariables, pathWarning } from './photo-path-rules.ts'
import type { SaveStatus } from './use-settings.ts'

interface PhotoPathSettingProps {
  setting: SettingOfType<'photoPath'>
  disabledReason?: string
  status?: SaveStatus
  save: (value: SettingValue) => void
}

export function PhotoPathSetting({ setting, disabledReason, status, save }: PhotoPathSettingProps) {
  const shown = <code>{String(setting.value).split(/(?<=\/)/).map((segment) => <span class="path-segment"><ColoredPath path={segment} /></span>)}</code>
  return (
    <ChangeableSetting setting={setting} disabledReason={disabledReason} status={status} shown={shown}>
      {(editing) => <PhotoPathForm setting={setting} editing={editing} save={save} />}
    </ChangeableSetting>
  )
}

interface PhotoPathFormProps {
  setting: SettingOfType<'photoPath'>
  editing: Editing
  save: (value: SettingValue) => void
}

function PhotoPathForm({ setting, editing, save }: PhotoPathFormProps) {
  const [path, setPath] = useState(String(setting.value))
  const [explained, setExplained] = useState<string | undefined>(undefined)
  const field = useRef<HTMLTextAreaElement>(null)
  const changed = path !== setting.value
  const problem = changed ? pathProblem(path) : undefined
  // A path that only needs another name isn't called wrong until someone tries to save it.
  const isUnfinished = path.endsWith('/') && !pathProblem(`${path}a`)
  const shownProblem = isUnfinished && explained !== path ? undefined : problem
  const warning = shownProblem ? undefined : pathWarning(path)
  const { key, name, description } = setting

  function saveOrExplain() {
    if (!problem) return save(path)
    setExplained(path)
    field.current?.focus()
  }

  return (
    <SettingForm name={name} editing={editing} canSave={changed && !shownProblem} save={saveOrExplain}>
      <PathField
        path={path}
        setPath={setPath}
        ref={field}
        readOnly={editing.saving}
        aria-labelledby={`${key}-name`}
        aria-describedby={`${description ? `${key}-description ` : ''}${key}-error ${key}-note`}
        aria-invalid={shownProblem !== undefined}
      />
      <div>
        <p class="setting-error" id={`${key}-error`} role="alert">{shownProblem ?? editing.failure}</p>
        <p class="setting-hint">Variables: {pathVariables.map(({ text }) => text).join(', ')}</p>
      </div>
      <p class="path-example"><span>Example</span> <code>{pathExample(path)}</code></p>
      <div id={`${key}-note`}>
        <div class="path-warning" role="status">{warning && <Alert variant="warning" message={warning} />}</div>
        <p class="setting-hint">A new path applies to new photos only. Photos already on the server aren't moved.</p>
      </div>
    </SettingForm>
  )
}
