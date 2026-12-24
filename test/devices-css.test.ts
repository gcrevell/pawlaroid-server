import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../web/settings/devices.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const query = '@media (prefers-reduced-motion: no-preference) {'
const start = css.indexOf(query)
let end = start + query.length
for (let depth = 1; depth > 0 && end < css.length; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0
const outside = css.slice(0, start) + css.slice(end)

test('devices.css has a no-preference block, and every animation, transition and @keyframes is inside it', () => {
  assert.ok(start >= 0 && end > start + query.length, 'the block is there and closed')
  assert.ok(/animation:/.test(css.slice(start, end)), 'and holds animations')
  assert.deepEqual(outside.match(/@keyframes|\banimation[\w-]*\s*:|\btransition[\w-]*\s*:/g), null)
})

test('outside the block, the crumbled QR hides its corners and the signed-in tile is hidden, so both hold with reduced motion on too', () => {
  assert.match(outside, /\.qr-code--crumbled \.qr-finder \{ opacity: 0; \}/)
  assert.match(outside, /\.qr-tile--signed-in \{ display: none; \}/)
})
