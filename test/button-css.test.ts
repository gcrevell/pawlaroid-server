import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buttonColorTokens } from '../web/components/button.tsx'

const css = readFileSync(new URL('../web/pawlaroid.css', import.meta.url), 'utf8')
const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')))

test('every token a ButtonColor name points at is defined in :root', () => {
  for (const token of Object.values(buttonColorTokens)) {
    assert.ok(root.includes(`${token}:`), `${token} is defined in :root`)
  }
})
