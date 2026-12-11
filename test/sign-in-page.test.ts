import { strict as assert } from 'node:assert'
import { after, before, test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { webDir } from '../server/web-files.ts'
import { createAccount } from './helpers/sign-in.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

let app: StartedApp

before(async () => {
  app = await startApp({ routes: v1Routes, webDir })
  await createAccount(app)
})

after(async () => {
  await app.close()
})

test('GET /auth/login answers the sign-in page', async () => {
  const res = await fetch(`${app.base}/auth/login`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.match(await res.text(), /<title>Sign in · Pawlaroid<\/title>/)
})

test('every file the sign-in page loads is served', async () => {
  const html = await (await fetch(`${app.base}/auth/login`)).text()
  const links = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(([, link]) => link)
  assert.notEqual(links.length, 0)
  for (const link of links) {
    const res = await fetch(new URL(link, `${app.base}/auth/login`))
    assert.equal(res.status, 200, link)
  }
})

test('without JavaScript the sign-in page says it needs it', async () => {
  const html = await (await fetch(`${app.base}/auth/login`)).text()
  assert.match(html, /<noscript>Signing in to Pawlaroid needs JavaScript\. Turn it on, then reload this page\.<\/noscript>/)
})

for (const method of ['GET', 'HEAD']) {
  test(`${method} /auth/setup sends you to sign in once there is an account`, async () => {
    const res = await fetch(`${app.base}/auth/setup`, { method, redirect: 'manual' })
    assert.equal(res.status, 302)
    assert.equal(res.headers.get('location'), '/auth/login')
    assert.equal(await res.text(), '')
  })
}

test('HEAD /auth/login answers once there is an account', async () => {
  const res = await fetch(`${app.base}/auth/login`, { method: 'HEAD', redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('the Create account page script is still served once there is an account', async () => {
  const res = await fetch(`${app.base}/auth/setup.js`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('the sign-in page script is served once there is an account', async () => {
  const res = await fetch(`${app.base}/auth/login.js`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})
