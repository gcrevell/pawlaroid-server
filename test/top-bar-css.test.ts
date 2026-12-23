import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../web/pawlaroid.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const query = '@media (min-width: 600px) {'
const start = css.indexOf(query)
const end = css.indexOf('\n}', start)
const wide = css.slice(start + query.length, end)
const narrow = css.slice(0, start) + css.slice(end)

test('under 600px the bar shows the menu and hides the actions, and from 600px up it swaps them', () => {
  assert.ok(start >= 0 && end > start, 'the 600px block is there and closed')
  assert.match(narrow, /\.top-bar-main, \.top-bar-actions \{ display: none;/)
  assert.match(narrow, /\.top-bar-menu \{[^}]*display: flex;/)
  assert.match(wide, /\.top-bar-main, \.top-bar-actions \{ display: flex; \}/)
  assert.match(wide, /\.top-bar-menu \{ display: none; \}/)
})

test('the bar\'s parts sit 8px apart under 600px and 16px apart from 600px up', () => {
  assert.match(narrow, /\.top-bar \{[^}]*gap: 8px;/)
  assert.match(wide, /\.top-bar \{ gap: 16px; \}/)
})

test('the panel draws its line above the last link only', () => {
  assert.match(css, /\.top-bar-panel \.button:last-child::before \{[^}]*height: 1px;/)
  assert.doesNotMatch(css, /\.top-bar-panel \.button \+ \.button/)
})

test('the panel fades in only when reduced motion is not requested', () => {
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.top-bar-panel \{ animation: top-bar-panel-in 160ms/)
  assert.deepEqual(narrow.replace(/@media \(prefers-reduced-motion: no-preference\) \{[^}]*\{[^}]*\}\s*\}/, '').match(/\.top-bar-panel[^{]*\{[^}]*animation/g), null)
})
