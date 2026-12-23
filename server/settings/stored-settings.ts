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

export function storeSettings(db: DatabaseSync, userId: number, changes: { key: SettingKey, value: SettingValue }[], now: number): void {
  const saveServer = db.prepare(`
    INSERT INTO settings (user_id, key, value, updated_at) VALUES (NULL, ?, ?, ?)
    ON CONFLICT (key) WHERE user_id IS NULL DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `)
  const saveAccount = db.prepare(`
    INSERT INTO settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id, key) WHERE user_id IS NOT NULL DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `)
  db.exec('BEGIN')
  try {
    for (const { key, value } of changes) {
      const definition: SettingDefinition = settingDefinitions[key]
      const json = JSON.stringify(value)
      if (definition.scope === 'server') saveServer.run(storedKey(key), json, now)
      else saveAccount.run(userId, storedKey(key), json, now)
    }
    db.exec('COMMIT')
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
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
