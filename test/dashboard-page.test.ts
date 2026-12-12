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

test('GET /dashboard answers the Dashboard page', async () => {
  const res = await fetch(`${app.base}/dashboard`, { headers })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.match(await res.text(), /<title>Dashboard · Pawlaroid<\/title>/)
})

test('every file the Dashboard page loads is served', async () => {
  const html = await (await fetch(`${app.base}/dashboard`, { headers })).text()
  const links = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(([, link]) => link)
  assert.notEqual(links.length, 0)
  for (const link of links) {
    const res = await fetch(new URL(link, `${app.base}/dashboard`))
    assert.equal(res.status, 200, link)
  }
})

test('without JavaScript the Dashboard page says it needs it', async () => {
  const html = await (await fetch(`${app.base}/dashboard`, { headers })).text()
  assert.match(html, /<noscript>Seeing your dashboard needs JavaScript\. Turn it on, then reload this page\.<\/noscript>/)
})
