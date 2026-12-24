import { useEffect, useRef, useState } from 'preact/hooks'
import { getMe, getSettings, saveSetting, UnreachableError } from '../api/client.ts'
import type { SectionResponse, SettingKey, SettingsResponse, SettingValue } from '../api/types.ts'
import { useLoad, type LoadState } from '../components/use-load.ts'

const longestSaveMs = 10_000

interface SettingsData {
  isAdmin: boolean
  sections: SectionResponse[]
}

export type SaveStatus =
  | { step: 'saving'; value: SettingValue }
  | { step: 'saved' }
  | { step: 'failed'; error: string }

type SaveStatuses = Partial<Record<SettingKey, SaveStatus>>

/** `state` holds the last values the server sent, with the ones still being saved on top. */
export function useSettings(): {
  state: LoadState<SettingsData>
  statuses: SaveStatuses
  save: (key: SettingKey, value: SettingValue) => void
  retry: () => void
} {
  const { state, setState, retry } = useLoad(loadSettings)
  const [statuses, setStatuses] = useState<SaveStatuses>({})
  const unsent = useRef(new Map<SettingKey, SettingValue>())
  const sending = useRef<AbortController | undefined>(undefined)

  useEffect(() => () => sending.current?.abort(), [])

  function setStatus(key: SettingKey, status: SaveStatus) {
    setStatuses((current) => ({ ...current, [key]: status }))
  }

  function save(key: SettingKey, value: SettingValue) {
    unsent.current.set(key, value)
    setStatus(key, { step: 'saving', value })
    if (!sending.current) void sendInTurn()
  }

  // One request at a time, so changes reach the server in order and each answer is newer than the last.
  async function sendInTurn() {
    const controller = new AbortController()
    const { signal } = controller
    sending.current = controller
    for (const [key, value] of unsent.current) { // also visits what's added meanwhile
      unsent.current.delete(key)
      const outcome = await send(key, value, signal)
      if (signal.aborted) return
      if (!unsent.current.has(key)) setStatus(key, outcome)
    }
    sending.current = undefined
  }

  async function send(key: SettingKey, value: SettingValue, signal: AbortSignal): Promise<SaveStatus> {
    try {
      const orTooLong = AbortSignal.any([signal, AbortSignal.timeout(longestSaveMs)])
      const sections = sectionsIn(await saveSetting(key, value, orTooLong))
      if (!signal.aborted) setState((current) => current.status === 'ready' ? { ...current, sections } : current)
      return { step: 'saved' }
    } catch (err) {
      return { step: 'failed', error: messageOf(err) }
    }
  }

  return {
    state: state.status === 'ready' ? { ...state, sections: withUnsaved(state.sections, statuses) } : state,
    statuses,
    save,
    retry,
  }
}

async function loadSettings(signal: AbortSignal): Promise<SettingsData> {
  const [{ isAdmin }, response] = await Promise.all([getMe(signal), getSettings(signal)])
  return { isAdmin, sections: sectionsIn(response) }
}

function sectionsIn({ settings }: SettingsResponse): SectionResponse[] {
  return settings.flatMap((group) => group.sections)
}

function withUnsaved(sections: SectionResponse[], statuses: SaveStatuses): SectionResponse[] {
  return sections.map((section) => ({
    ...section,
    settings: section.settings.map((setting) => {
      const status = statuses[setting.key]
      return status?.step === 'saving' ? { ...setting, value: status.value } : setting
    }),
  }))
}

function messageOf(err: unknown): string {
  if (err instanceof UnreachableError) return "Couldn't save this. The server didn't answer."
  return err instanceof Error ? err.message : String(err)
}
