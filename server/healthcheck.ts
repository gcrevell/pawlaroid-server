import { readFileSync } from 'node:fs'
import { messageOf } from './message-of.ts'
import { defaultSettings } from './settings/default-settings.ts'
import { parseSettings, settingsFile } from './settings/load-settings.ts'

function configuredPort(file: string): number {
  try {
    return parseSettings(readFileSync(file, 'utf8'), file).port
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return defaultSettings.port
    throw err
  }
}

try {
  const url = `http://127.0.0.1:${configuredPort(settingsFile())}/api/v1/info`
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`)
} catch (err) {
  process.stderr.write(`Pawlaroid isn't healthy. ${messageOf((err as Error).cause ?? err)}\n`)
  process.exit(1)
}
