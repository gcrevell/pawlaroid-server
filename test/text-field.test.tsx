import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { TextField } from '../web/components/text-field.tsx'

// Browsers have spellcheck and autocorrect properties that happy-dom lacks, and Preact sets the property where there is one.
Object.defineProperty(HTMLInputElement.prototype, 'spellcheck', {
  get(this: HTMLInputElement) { return this.getAttribute('spellcheck') !== 'false' },
  set(this: HTMLInputElement, value: boolean) { this.setAttribute('spellcheck', String(value)) },
})
Object.defineProperty(HTMLInputElement.prototype, 'autocorrect', {
  get(this: HTMLInputElement) { return this.getAttribute('autocorrect') !== 'off' },
  set(this: HTMLInputElement, value: boolean) { this.setAttribute('autocorrect', value ? 'on' : 'off') },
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
