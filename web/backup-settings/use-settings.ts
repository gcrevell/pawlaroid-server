import { getSettings } from '../api/client.ts'
import { useLoad } from '../components/use-load.ts'

export function useSettings() {
  return useLoad(getSettings)
}
