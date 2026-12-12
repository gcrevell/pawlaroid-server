import { strict as assert } from 'node:assert'
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { promisify } from 'node:util'
import { v1Routes } from '../server/api/v1/routes.ts'
import { startApp } from './helpers/start-app.ts'

const root = mkdtempSync(join(tmpdir(), 'pawlaroid-healthcheck-'))
after(() => rmSync(root, { recursive: true, force: true }))

function configDir(settings?: object): string {
  const dir = mkdtempSync(join(root, 'config-'))
  if (settings !== undefined) writeFileSync(join(dir, 'settings.json'), JSON.stringify(settings))
  return dir
}

async function healthcheck(dir: string): Promise<{ healthy: boolean, stderr: string }> {
  try {
    const { stderr } = await promisify(execFile)(process.execPath, ['server/healthcheck.ts'], { env: { ...process.env, PAWLAROID_CONFIG_DIR: dir } })
    return { healthy: true, stderr }
  } catch (err) {
    return { healthy: false, stderr: (err as { stderr: string }).stderr }
  }
}

async function unusedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  await new Promise((resolve) => server.close(resolve))
  return port
}

test('the health check passes when Pawlaroid answers on the port in the settings', async () => {
  const app = await startApp({ routes: v1Routes })
  try {
    assert.deepEqual(await healthcheck(configDir({ port: Number(new URL(app.base).port) })), { healthy: true, stderr: '' })
  } finally {
    await app.close()
  }
})

test('the health check fails, and says why, when nothing answers on the port in the settings', async () => {
  const port = await unusedPort()
  const { healthy, stderr } = await healthcheck(configDir({ port }))
  assert.equal(healthy, false)
  assert.match(stderr, new RegExp(`^Pawlaroid isn't healthy\\. connect ECONNREFUSED 127\\.0\\.0\\.1:${port}\\.\\n$`))
})

test('the health check fails on settings Pawlaroid would refuse to start with', async () => {
  const { healthy, stderr } = await healthcheck(configDir({ port: 'eighty' }))
  assert.equal(healthy, false)
  assert.match(stderr, /^Pawlaroid isn't healthy\. "port" in .*settings\.json is "eighty"\./)
})

test('the health check uses the default port without writing a settings file when there is none', async () => {
  const dir = configDir()
  const { stderr } = await healthcheck(dir)
  assert.equal(existsSync(join(dir, 'settings.json')), false)
  if (stderr !== '') assert.match(stderr, /127\.0\.0\.1:7875\./)
})
