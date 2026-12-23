import { strict as assert } from 'node:assert'
import { after, before, test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { webDir } from '../server/web-files.ts'
import { createAccount, sessionToken, signIn } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

let app: StartedApp
let headers: { Cookie: string }

before(async () => {
  app = await startApp({ routes: v1Routes, webDir })
  await createAccount(app)
  headers = { Cookie: `pawlaroid_session=${sessionToken(await signIn(app))}` }
})

after(async () => {
  await app.close()
})

test('GET /settings answers the Settings page, and asks browsers not to keep it', async () => {
  const res = await fetch(`${app.base}/settings`, { headers })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.match(await res.text(), /<title>Settings · Pawlaroid<\/title>/)
})

test('GET /settings sends someone who isn\'t signed in to the sign-in page, without the page', async () => {
  for (const method of ['GET', 'HEAD']) {
    const res = await fetch(`${app.base}/settings`, { method, redirect: 'manual' })
    assert.equal(res.status, 302)
    assert.equal(res.headers.get('location'), '/auth/login')
    assert.equal(await res.text(), '')
  }
})

test('without JavaScript the Settings page says it needs it', async () => {
  const html = await (await fetch(`${app.base}/settings`, { headers })).text()
  assert.match(html, /<noscript>Changing your settings needs JavaScript\. Turn it on, then reload this page\.<\/noscript>/)
})

test('every file the Settings page loads is served', async () => {
  const html = await (await fetch(`${app.base}/settings`, { headers })).text()
  const links = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(([, link]) => link)
  assert.notEqual(links.length, 0)
  for (const link of links) {
    const res = await fetch(new URL(link, `${app.base}/settings`))
    assert.equal(res.status, 200, link)
  }
})
