import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buttonColors } from '@satellite-nebula/preact'

const css = readFileSync(new URL('../web/pawlaroid.css', import.meta.url), 'utf8')
const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')))

test('every custom property a ButtonColor name points at is defined in :root', () => {
  for (const [name, value] of Object.entries(buttonColors)) {
    const property = /^var\((--[\w-]+)\)$/.exec(value)?.[1]
    assert.ok(property, `${name} maps to ${value}, which is not of the form var(--property)`)
    assert.ok(root.includes(`${property}:`), `${property} is defined in :root`)
  }
})
