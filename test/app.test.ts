import { strict as assert } from 'node:assert'
import { after, before, test } from 'node:test'
import { v1Routes } from '../server/api/v1/routes.ts'
import { defaultSettings } from '../server/settings/default-settings.ts'
import { serverVersion } from '../server/version.ts'
import { startApp, type StartedApp } from './helpers/start-app.ts'

let app: StartedApp
let base: string

before(async () => {
  app = await startApp({
    routes: [
      ...v1Routes,
      { method: 'GET', path: '/api/test/ping', auth: 'public', handle: () => ({ body: { pong: true } }) },
      { method: 'GET', path: '/api/test/ip', auth: 'public', handle: (request) => ({ body: { ip: request.ip } }) },
      { method: 'GET', path: '/api/test/params', auth: 'public', handle: (request) => ({ body: { params: request.params } }) },
      { method: 'GET', path: '/api/test/things/{id}', auth: 'public', handle: (request) => ({ body: { params: request.params } }) },
      { method: 'GET', path: '/api/test/things/{id}/parts/{part}', auth: 'public', handle: (request) => ({ body: { params: request.params } }) },
      { method: 'GET', path: '/api/test/things/new', auth: 'public', handle: () => ({ body: { literal: true } }) },
    ],
  })
  base = app.base
})

after(async () => {
  await app.close()
})

test('an unknown path is a 404', async () => {
  const res = await fetch(`${base}/nope`)
  assert.equal(res.status, 404)
})

test('GET /api/v1/info returns the server version, and that setup is needed', async () => {
  const res = await fetch(`${base}/api/v1/info`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.deepEqual(await res.json(), { version: serverVersion(), setupNeeded: true, publicUrl: null })
})

test('GET /api/v1/info returns the publicUrl setting when it is set', async () => {
  const withPublicUrl = await startApp({ routes: v1Routes, settings: { ...defaultSettings, publicUrl: 'https://pawlaroid.example.com' } })
  try {
    const res = await fetch(`${withPublicUrl.base}/api/v1/info`)
    assert.deepEqual(await res.json(), { version: serverVersion(), setupNeeded: true, publicUrl: 'https://pawlaroid.example.com' })
  } finally {
    await withPublicUrl.close()
  }
})

test('GET /api/v1/info says setup is not needed once there is an account', async () => {
  const withAccount = await startApp({ routes: v1Routes })
  try {
    withAccount.db.prepare(`INSERT INTO users (username, created_at) VALUES ('alex', 0)`).run()
    const res = await fetch(`${withAccount.base}/api/v1/info`)
    assert.deepEqual(await res.json(), { version: serverVersion(), setupNeeded: false, publicUrl: null })
  } finally {
    await withAccount.close()
  }
})

test('another method on /api/v1/info is a 405', async () => {
  const res = await fetch(`${base}/api/v1/info`, { method: 'POST' })
  assert.equal(res.status, 405)
  assert.equal(res.headers.get('allow'), 'GET')
})

test('a route passed to createApp answers', async () => {
  const res = await fetch(`${base}/api/test/ping`)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { pong: true })
})

test('a path parameter reaches the handler in request.params', async () => {
  const res = await fetch(`${base}/api/test/things/abc123`)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { params: { id: 'abc123' } })
})

test('several path parameters each reach the handler', async () => {
  const res = await fetch(`${base}/api/test/things/abc123/parts/7`)
  assert.deepEqual(await res.json(), { params: { id: 'abc123', part: '7' } })
})

test('request.params is empty on a route without parameters', async () => {
  const res = await fetch(`${base}/api/test/params`)
  assert.deepEqual(await res.json(), { params: {} })
})

test('another method on a route with a parameter is a 405', async () => {
  const res = await fetch(`${base}/api/test/things/abc123`, { method: 'DELETE' })
  assert.equal(res.status, 405)
  assert.equal(res.headers.get('allow'), 'GET')
})

test('a path with an extra segment past a route with a parameter is a 404', async () => {
  const res = await fetch(`${base}/api/test/things/abc123/extra`)
  assert.equal(res.status, 404)
})

test('an empty segment where a parameter goes is a 404', async () => {
  const res = await fetch(`${base}/api/test/things/`)
  assert.equal(res.status, 404)
})

test('a literal route wins over a parameter route listed before it', async () => {
  const res = await fetch(`${base}/api/test/things/new`)
  assert.deepEqual(await res.json(), { literal: true })
})

test('a method that two matching routes both answer is named once in a 405', async () => {
  const res = await fetch(`${base}/api/test/things/new`, { method: 'DELETE' })
  assert.equal(res.status, 405)
  assert.equal(res.headers.get('allow'), 'GET')
  assert.deepEqual(await res.json(), { error: '/api/test/things/new only answers GET.' })
})

test('a query string is not part of what a parameter matches', async () => {
  const res = await fetch(`${base}/api/test/things/abc123?part=7`)
  assert.deepEqual(await res.json(), { params: { id: 'abc123' } })
})

test('request.ip is the address the request came from', async () => {
  const res = await fetch(`${base}/api/test/ip`)
  assert.deepEqual(await res.json(), { ip: '127.0.0.1' })
})
