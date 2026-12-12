import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { SignInForm } from '../web/auth/login/sign-in-form.tsx'

let assigned: string[]

beforeEach(() => {
  assigned = []
  mock.method(location, 'assign', (url: string) => { assigned.push(url) })
})

afterEach(() => mock.restoreAll())

async function signInWith(response: Response) {
  mock.method(globalThis, 'fetch', () => Promise.resolve(response))
  render(<SignInForm />)
  fireEvent.input(screen.getByLabelText('Username'), { target: { value: 'alex' } })
  fireEvent.input(screen.getByLabelText('Password'), { target: { value: 'hunter2' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!)
  await act(() => new Promise((done) => setImmediate(done)))
}

test('signing in goes to the Dashboard', async () => {
  await signInWith(Response.json({}, { status: 201 }))
  assert.deepEqual(assigned, ['/dashboard'])
})

test('a refused sign-in stays on the page with its error', async () => {
  await signInWith(Response.json({ error: 'Wrong username or password.' }, { status: 401 }))
  assert.deepEqual(assigned, [])
  assert.equal(screen.getByRole('alert').textContent, 'Wrong username or password.')
})
