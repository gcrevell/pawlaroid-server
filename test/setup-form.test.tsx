import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen } from '@testing-library/preact'
import { SetupForm } from '../web/auth/setup/setup-form.tsx'

const fields = [
  { label: 'Setup code', name: 'code', type: 'text', autocomplete: 'one-time-code' },
  { label: 'Username', name: 'username', type: 'text', autocomplete: 'username' },
  { label: 'Password', name: 'password', type: 'password', autocomplete: 'new-password' },
  { label: 'Confirm password', name: 'confirm', type: 'password', autocomplete: 'new-password' },
]

for (const { label, name, type, autocomplete } of fields) {
  test(`the ${label} field is a required ${type} input named ${name}, completing as ${autocomplete}`, () => {
    render(<SetupForm />)
    const input = screen.getByLabelText<HTMLInputElement>(label)
    assert.equal(input.name, name)
    assert.equal(input.type, type)
    assert.equal(input.getAttribute('autocomplete'), autocomplete)
    assert.equal(input.required, true)
  })
}

test('the Setup code and Username fields turn autocorrect off, and Username autocapitalize too', () => {
  render(<SetupForm />)
  const code = screen.getByLabelText('Setup code')
  const username = screen.getByLabelText('Username')
  assert.equal(code.getAttribute('autocorrect'), 'off')
  assert.equal(username.getAttribute('autocorrect'), 'off')
  assert.equal(username.getAttribute('autocapitalize'), 'none')
})

test('the form ends in a Create account submit button', () => {
  render(<SetupForm />)
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Create account' })
  assert.equal(button.type, 'submit')
})

test('the error alert starts hidden', () => {
  const { container } = render(<SetupForm />)
  const alert = container.querySelector('.alert--error')
  assert.equal(alert?.hasAttribute('hidden'), true)
})
