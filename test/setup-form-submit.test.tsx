import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { SetupForm } from '../web/auth/setup/setup-form.tsx'
import { signedInPath } from '../web/auth/login/use-sign-in.ts'

interface Call {
  path: string
  init: RequestInit
  reply: (body: unknown, status?: number) => Promise<void>
  fail: () => Promise<void>
}

const wrongCode = "That setup code isn't right. Pawlaroid prints the current one in its log when it starts."
const hasAccount = 'Pawlaroid already has an account. Sign in instead.'
const tooShort = 'A password needs at least 12 characters.'
const unreachable = "Couldn't reach Pawlaroid. Check your connection and try again."

let calls: Call[]
let assigned: string[]

beforeEach(() => {
  calls = []
  assigned = []
  mock.method(location, 'assign', (url: string) => { assigned.push(url) })
  mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const settle = (finish: () => void) => act(async () => {
      finish()
      await new Promise((done) => setImmediate(done))
    })
    calls.push({
      path,
      init,
      reply: (body, status = 200) => settle(() => resolve(Response.json(body, { status }))),
      fail: () => settle(() => reject(new TypeError('Failed to fetch'))),
    })
  }))
})

afterEach(() => {
  mock.restoreAll()
})

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const submitButton = () => screen.getByRole<HTMLButtonElement>('button')
const message = (container: Element) => container.querySelector('.alert--error')?.textContent
const selected = (input: HTMLInputElement) => input.selectionStart === 0 && input.selectionEnd === input.value.length
const shown = (container: Element) => container.querySelector('.alert--error')?.hasAttribute('hidden') === false

function fill(confirm = 'a long passphrase') {
  fireEvent.input(field('Setup code'), { target: { value: '7KQ2-M9XD-PL4R' } })
  fireEvent.input(field('Username'), { target: { value: 'alex' } })
  fireEvent.input(field('Password'), { target: { value: 'a long passphrase' } })
  fireEvent.input(field('Confirm password'), { target: { value: confirm } })
}

async function submit(container: Element, confirm?: string) {
  fill(confirm)
  await act(() => { fireEvent.submit(container.querySelector('form') as HTMLFormElement) })
}

async function refused(body: unknown, status: number) {
  const { container } = render(<SetupForm />)
  await submit(container)
  await calls[0].reply(body, status)
  return container
}

test('an accepted setup posts the code, username and password, then goes where signing in goes', async () => {
  const { container } = render(<SetupForm />)
  await submit(container)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/api/v1/setup')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(new Headers(calls[0].init.headers).get('Content-Type'), 'application/json')
  assert.deepEqual(JSON.parse(calls[0].init.body as string), { code: '7KQ2-M9XD-PL4R', username: 'alex', password: 'a long passphrase' })
  assert.deepEqual(assigned, [])
  await calls[0].reply({ user: { id: 1, username: 'alex' } }, 201)
  assert.deepEqual(assigned, [signedInPath])
  assert.equal(submitButton().disabled, true)
})

test('passwords that differ make no request, show a message and mark and select Confirm password', async () => {
  const { container } = render(<SetupForm />)
  await submit(container, 'another passphrase')
  assert.equal(calls.length, 0)
  assert.equal(message(container), "The passwords don't match.")
  assert.equal(shown(container), true)
  assert.equal(field('Confirm password').getAttribute('aria-invalid'), 'true')
  assert.equal(field('Setup code').getAttribute('aria-invalid'), 'false')
  assert.ok(selected(field('Confirm password')))
  assert.ok(!selected(field('Password')))
  assert.equal(submitButton().disabled, false)
})

test('while the request runs, every field and the button are disabled and the button says Creating account…', async () => {
  const { container } = render(<SetupForm />)
  await submit(container)
  for (const label of ['Setup code', 'Username', 'Password', 'Confirm password']) assert.equal(field(label).disabled, true)
  assert.equal(submitButton().disabled, true)
  assert.equal(submitButton().textContent, 'Creating account…')
  assert.equal(shown(container), false)
})

test('a wrong setup code (403) shows its message, marks and selects Setup code, and enables the form', async () => {
  const container = await refused({ error: wrongCode }, 403)
  assert.equal(message(container), wrongCode)
  assert.equal(field('Setup code').getAttribute('aria-invalid'), 'true')
  assert.equal(field('Confirm password').getAttribute('aria-invalid'), 'false')
  assert.ok(selected(field('Setup code')))
  assert.ok(!selected(field('Confirm password')))
  assert.equal(field('Setup code').disabled, false)
  assert.equal(submitButton().disabled, false)
  assert.equal(submitButton().textContent, 'Create account')
  assert.deepEqual(assigned, [])
})

for (const [status, error] of [[400, tooShort], [409, hasAccount]] as const) {
  test(`a ${status} shows its message, marks no field, and stays on the page with the form enabled`, async () => {
    const container = await refused({ error }, status)
    assert.equal(message(container), error)
    assert.equal(shown(container), true)
    assert.equal(field('Setup code').getAttribute('aria-invalid'), 'false')
    assert.equal(field('Confirm password').getAttribute('aria-invalid'), 'false')
    assert.equal(field('Username').disabled, false)
    assert.equal(submitButton().disabled, false)
    assert.deepEqual(assigned, [])
  })
}

test('a refusal with no message says Pawlaroid could not create the account', async () => {
  const container = await refused({}, 500)
  assert.equal(message(container), "Pawlaroid couldn't create your account. Try again.")
})

test('a network failure says Pawlaroid could not be reached and enables the form', async () => {
  const { container } = render(<SetupForm />)
  await submit(container)
  await calls[0].fail()
  assert.equal(message(container), unreachable)
  assert.equal(submitButton().disabled, false)
  assert.deepEqual(assigned, [])
})

test('submitting again after a refusal clears the message while the request runs', async () => {
  const container = await refused({ error: wrongCode }, 403)
  await act(() => { fireEvent.submit(container.querySelector('form') as HTMLFormElement) })
  assert.equal(calls.length, 2)
  assert.equal(shown(container), false)
  assert.equal(field('Setup code').getAttribute('aria-invalid'), 'false')
})
