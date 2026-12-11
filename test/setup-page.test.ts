import { strict as assert } from 'node:assert'
import { after, before, test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { webDir } from '../server/web-files.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

let app: StartedApp

before(async () => {
  app = await startApp({ routes: v1Routes, webDir })
})

after(async () => {
  await app.close()
})

test('GET /auth/setup answers the Create account page', async () => {
  const res = await fetch(`${app.base}/auth/setup`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.match(await res.text(), /<title>Create your account · Pawlaroid<\/title>/)
})

test('every file the Create account page loads is served', async () => {
  const html = await (await fetch(`${app.base}/auth/setup`)).text()
  const links = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(([, link]) => link)
  assert.notEqual(links.length, 0)
  for (const link of links) {
    const res = await fetch(new URL(link, `${app.base}/auth/setup`))
    assert.equal(res.status, 200, link)
  }
})

test('without JavaScript the Create account page says it needs it', async () => {
  const html = await (await fetch(`${app.base}/auth/setup`)).text()
  assert.match(html, /<noscript>Setting up Pawlaroid needs JavaScript\. Turn it on, then reload this page\.<\/noscript>/)
})

for (const method of ['GET', 'HEAD']) {
  test(`${method} /auth/login sends you to setup while there are no accounts`, async () => {
    const res = await fetch(`${app.base}/auth/login`, { method, redirect: 'manual' })
    assert.equal(res.status, 302)
    assert.equal(res.headers.get('location'), '/auth/setup')
    assert.equal(await res.text(), '')
  })
}

test('HEAD /auth/setup answers while there are no accounts', async () => {
  const res = await fetch(`${app.base}/auth/setup`, { method: 'HEAD', redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('the sign-in page script is still served while there are no accounts', async () => {
  const res = await fetch(`${app.base}/auth/login.js`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('the Create account page script is served while there are no accounts', async () => {
  const res = await fetch(`${app.base}/auth/setup.js`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})
