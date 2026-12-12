import { tokenHash } from '../../server/sessions/sessions.ts'
import { testSetupCode, type StartedApp } from './start-app.ts'

export const password = 'a long passphrase'

export async function createAccount(app: StartedApp, username = 'alex'): Promise<void> {
  const res = await post(app, '/api/v1/setup', { code: testSetupCode, username, password })
  if (res.status !== 201) throw new Error(`Setup answered ${res.status}.`)
  app.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(sessionToken(res)))
}

export function signIn(app: StartedApp, fields: Record<string, unknown> = {}, headers: Record<string, string> = {}): Promise<Response> {
  return post(app, '/api/v1/sessions', { username: 'alex', password, ...fields }, headers)
}

function post(app: StartedApp, path: string, body: Record<string, unknown>, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${app.base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

export function sessionToken(res: Response): string {
  const token = /^(?:__Host-)?pawlaroid_session=([^;]+)/.exec(res.headers.getSetCookie()[0] ?? '')?.[1]
  if (token === undefined) throw new Error('The response set no session cookie.')
  return token
}
