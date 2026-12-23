import { strict as assert } from 'node:assert'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { setTimeout } from 'node:timers/promises'

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  await new Promise((resolve) => server.close(resolve))
  return port
}

// Runs the real server in its own process, on folders of its own. Each start gets its own port, as if its settings were changed.
export function runServer(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pawlaroid-server-'))
  const config = join(root, 'config')
  const photos = join(root, 'photos')
  const children: ChildProcess[] = []
  t.after(() => {
    for (const child of children) child.kill('SIGKILL')
    rmSync(root, { recursive: true, force: true })
  })

  async function start() {
    mkdirSync(config, { recursive: true })
    const settings = JSON.stringify({ port: await freePort() })
    try {
      writeFileSync(join(config, 'settings.json'), settings)
    } catch {
      // A test can make the folder unwritable, and the server stops before it reads the settings.
    }
    const child = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PAWLAROID_CONFIG_DIR: config, PAWLAROID_PHOTOS_DIR: photos } })
    children.push(child)
    let output = ''
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.on('data', (chunk) => { output += chunk })
    const exit = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)))
    const exited = () => Promise.race([exit, setTimeout(30_000, undefined, { ref: false }).then(() => { throw new Error('Pawlaroid kept running.') })])
    const listening = () => t.waitFor(() => assert.match(output, /is listening on port/), { timeout: 30_000 })
    return { child, exited, output: () => output, listening }
  }
  return { root, config, photos, start }
}
