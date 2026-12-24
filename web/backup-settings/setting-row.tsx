import { Check } from 'lucide-preact'
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { SettingResponse } from '../api/types.ts'
import { SettingsRow } from '../components/settings-section.tsx'
import { SettingInfo } from './setting-info.tsx'
import type { SaveStatus } from './use-settings.ts'

const savedShowsForMs = 2000

interface SettingRowProps {
  setting: SettingResponse
  description?: string
  disabledReason?: string
  status?: SaveStatus
  below?: ComponentChildren
  children: ComponentChildren
}

/** Its name and description have the IDs `<key>-name` and `<key>-description`, for the control to point at. */
export function SettingRow({ setting, description, disabledReason, status, below, children }: SettingRowProps) {
  const justSaved = useJustSaved(status)
  const explanation = disabledReason ?? description
  const name = (
    <>
      <div class={disabledReason === undefined ? 'setting-name' : 'setting-name setting-name--disabled'}>
        <span class="setting-title">
          <span id={`${setting.key}-name`}>{setting.name}</span>
          {setting.info && <SettingInfo name={setting.name} info={setting.info} />}
        </span>
        <span role="status">{justSaved && <span class="setting-saved"><Check />Saved</span>}</span>
      </div>
      {explanation && <p class="setting-description" id={`${setting.key}-description`}>{explanation}</p>}
      <p class="setting-error" role="alert">{status?.step === 'failed' && status.error}</p>
    </>
  )
  return <SettingsRow name={name} below={below}>{children}</SettingsRow>
}

function useJustSaved(status: SaveStatus | undefined): boolean {
  const [over, setOver] = useState<SaveStatus | undefined>(undefined)

  useEffect(() => {
    if (status?.step !== 'saved') return
    const timer = setTimeout(() => setOver(status), savedShowsForMs)
    return () => clearTimeout(timer)
  }, [status])

  return status?.step === 'saved' && status !== over
}
