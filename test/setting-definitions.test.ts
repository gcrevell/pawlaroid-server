import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { settingDefinitions, settingSections } from '../server/settings/setting-definitions.ts'
import type { SettingDefinition } from '../server/settings/setting-definitions.ts'

const definitions: Record<string, SettingDefinition> = settingDefinitions

test('every setting is in exactly one section', () => {
  const listed = settingSections.flatMap((section) => section.settings)
  assert.deepEqual([...listed].sort(), Object.keys(definitions).sort())
})

test('every default passes its own limits', () => {
  for (const [key, definition] of Object.entries(definitions)) {
    if (definition.type === 'number') {
      assert.ok(definition.default >= (definition.min ?? -Infinity) && definition.default <= (definition.max ?? Infinity), key)
    }
    if (definition.type === 'dropdown') {
      assert.ok(definition.options.some((option) => option.value === definition.default), key)
    }
  }
})

test('each disabledWhen names a real setting and one of its values', () => {
  for (const [key, definition] of Object.entries(definitions)) {
    if (!definition.disabledWhen) continue
    const other = definitions[definition.disabledWhen.key]
    assert.ok(other, `${key} names ${definition.disabledWhen.key}`)
    const values: (string | boolean)[] = other.type === 'boolean' ? [true, false] : other.type === 'dropdown' ? other.options.map((option) => option.value) : []
    assert.ok(values.includes(definition.disabledWhen.is), key)
  }
})
