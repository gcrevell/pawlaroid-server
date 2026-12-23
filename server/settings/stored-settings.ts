import type { DatabaseSync } from 'node:sqlite'
import { settingDefinitions } from './setting-definitions.ts'
import type { SettingDefinition, SettingKey } from './setting-definitions.ts'

type Definitions = typeof settingDefinitions
type KeyInScope<Scope extends SettingDefinition['scope']> = {
  [Key in SettingKey]: Definitions[Key]['scope'] extends Scope ? Key : never
}[SettingKey]

type ValueOf<Definition extends SettingDefinition> =
  Definition extends { type: 'dropdown' } ? Definition['options'][number]['value']
  : Definition extends { type: 'number' } ? number
  : Definition extends { type: 'boolean' } ? boolean
  : string

export type SettingValue = boolean | number | string

export function serverSetting<Key extends KeyInScope<'server'>>(db: DatabaseSync, key: Key): ValueOf<Definitions[Key]> {
  return savedOrDefault(key, serverRow(db, key))
}

export function accountSetting<Key extends KeyInScope<'account'>>(db: DatabaseSync, userId: number, key: Key): ValueOf<Definitions[Key]> {
  return savedOrDefault(key, accountRow(db, userId, key))
}

export function settingValue(db: DatabaseSync, userId: number, key: SettingKey): SettingValue {
  const definition: SettingDefinition = settingDefinitions[key]
  return savedOrDefault(key, definition.scope === 'server' ? serverRow(db, key) : accountRow(db, userId, key))
}

function serverRow(db: DatabaseSync, key: SettingKey): unknown {
  return db.prepare('SELECT value FROM settings WHERE user_id IS NULL AND key = ?').get(storedKey(key))
}

function accountRow(db: DatabaseSync, userId: number, key: SettingKey): unknown {
  return db.prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(userId, storedKey(key))
}

function storedKey(key: SettingKey): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function savedOrDefault<Key extends SettingKey>(key: Key, row: unknown): ValueOf<Definitions[Key]> {
  const saved = row as { value: string } | undefined
  const value: unknown = saved ? JSON.parse(saved.value) : settingDefinitions[key].default
  return value as ValueOf<Definitions[Key]>
}
