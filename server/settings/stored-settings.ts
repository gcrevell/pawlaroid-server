import type { DatabaseSync } from 'node:sqlite'
import { settingDefinitions } from './setting-definitions.ts'
import type { SettingDefinition } from './setting-definitions.ts'

type Definitions = typeof settingDefinitions
type SettingKey = keyof Definitions
type KeyInScope<Scope extends SettingDefinition['scope']> = {
  [Key in SettingKey]: Definitions[Key]['scope'] extends Scope ? Key : never
}[SettingKey]

type ValueOf<Definition extends SettingDefinition> =
  Definition extends { type: 'dropdown' } ? Definition['options'][number]['value']
  : Definition extends { type: 'number' } ? number
  : Definition extends { type: 'boolean' } ? boolean
  : string

export function serverSetting<Key extends KeyInScope<'server'>>(db: DatabaseSync, key: Key): ValueOf<Definitions[Key]> {
  const row = db.prepare('SELECT value FROM settings WHERE user_id IS NULL AND key = ?').get(storedKey(key))
  return savedOrDefault(key, row)
}

export function accountSetting<Key extends KeyInScope<'account'>>(db: DatabaseSync, userId: number, key: Key): ValueOf<Definitions[Key]> {
  const row = db.prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(userId, storedKey(key))
  return savedOrDefault(key, row)
}

function storedKey(key: SettingKey): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function savedOrDefault<Key extends SettingKey>(key: Key, row: unknown): ValueOf<Definitions[Key]> {
  const saved = row as { value: string } | undefined
  const value: unknown = saved ? JSON.parse(saved.value) : settingDefinitions[key].default
  return value as ValueOf<Definitions[Key]>
}
