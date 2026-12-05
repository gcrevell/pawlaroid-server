import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { TextField } from '../web/components/text-field.tsx'

// happy-dom has no spellcheck property, which Preact sets in a browser; without it Preact drops the attribute.
Object.defineProperty(HTMLInputElement.prototype, 'spellcheck', {
  get(this: HTMLInputElement) { return this.getAttribute('spellcheck') !== 'false' },
  set(this: HTMLInputElement, value: boolean) { this.setAttribute('spellcheck', String(value)) },
})

test('a TextField’s label names its input', () => {
  render(<TextField label="Username" />)
  assert.equal(screen.getByLabelText('Username').tagName, 'INPUT')
})

test('a TextField passes its other props on to the input', () => {
  render(<TextField label="Username" name="username" required placeholder="alex" />)
  const input = screen.getByLabelText<HTMLInputElement>('Username')
  assert.equal(input.name, 'username')
  assert.equal(input.required, true)
  assert.equal(input.placeholder, 'alex')
})

test('a TextField leaves autocapitalize, autocorrect and spellcheck alone unless asked', () => {
  render(<TextField label="Username" />)
  const input = screen.getByLabelText('Username')
  assert.equal(input.hasAttribute('autocapitalize'), false)
  assert.equal(input.hasAttribute('autocorrect'), false)
  assert.equal(input.hasAttribute('spellcheck'), false)
})

test('a TextField turns them off when asked, with autocorrect as the attribute off', () => {
  render(<TextField label="Username" disableAutocapitalize disableAutocorrect disableSpellcheck />)
  const input = screen.getByLabelText<HTMLInputElement>('Username')
  assert.equal(input.getAttribute('autocapitalize'), 'none')
  assert.equal(input.getAttribute('autocorrect'), 'off')
  assert.equal(input.spellcheck, false)
})
