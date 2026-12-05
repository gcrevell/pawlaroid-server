import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render } from '@testing-library/preact'
import { useEffect } from 'preact/hooks'

let cleanedUp = false

function Effect() {
  useEffect(() => () => {
    cleanedUp = true
  }, [])
  return null
}

test('a component with an effect renders', () => {
  render(<Effect />)
  assert.equal(cleanedUp, false)
})

test("the last test's effect cleanups have run before the next test starts", () => {
  assert.equal(cleanedUp, true)
})
