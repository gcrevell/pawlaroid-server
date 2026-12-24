import { getMe, getSettings } from '../api/client.ts'
import type { SettingsResponse } from '../api/types.ts'
import { useLoad } from '../components/use-load.ts'

interface SettingsData extends SettingsResponse {
  isAdmin: boolean
}

export function useSettings() {
  return useLoad(loadSettings)
}

async function loadSettings(signal: AbortSignal): Promise<SettingsData> {
  const [{ isAdmin }, { settings }] = await Promise.all([getMe(signal), getSettings(signal)])
  return { isAdmin, settings }
}
