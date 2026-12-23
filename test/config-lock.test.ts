import { strict as assert } from 'node:assert'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout } from 'node:timers/promises'

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  await new Promise((resolve) => server.close(resolve))
  return port
}

function setUp(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pawlaroid-lock-'))
  const config = join(root, 'config')
  const photos = join(root, 'photos')
  const children: ChildProcess[] = []
  t.after(() => {
    for (const child of children) child.kill('SIGKILL')
    rmSync(root, { recursive: true, force: true })
  })

  // Each start gets its own port, as if its settings were changed.
  async function start() {
    mkdirSync(config, { recursive: true })
    writeFileSync(join(config, 'settings.json'), JSON.stringify({ port: await freePort() }))
    const child = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PAWLAROID_CONFIG_DIR: config, PAWLAROID_PHOTOS_DIR: photos } })
    children.push(child)
    let output = ''
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.on('data', (chunk) => { output += chunk })
    const exit = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)))
    const exited = () => Promise.race([exit, setTimeout(10_000, undefined, { ref: false }).then(() => { throw new Error('Pawlaroid kept running.') })])
    const listening = () => t.waitFor(() => assert.match(output, /is listening on port/), { timeout: 10_000 })
    return { child, exited, output: () => output, listening }
  }
  return { config, photos, start }
}

test('a second Pawlaroid on the same folders is refused before it touches anything, and add-admin still works', async (t) => {
  const { config, photos, start } = setUp(t)
  const first = await start()
  await first.listening()
  writeFileSync(join(photos, '.incoming', 'staged'), 'half a photo')

  const second = await start()
  assert.equal(await second.exited(), 1)
  assert.match(second.output(), new RegExp(`Pawlaroid didn't start. Another Pawlaroid is using ${config}\\. Stop it, or give this one its own folders`))
  assert.deepEqual(readdirSync(join(photos, '.incoming')), ['staged'])

  const added = execFileSync(process.execPath, ['scripts/add-admin.ts'], { env: { ...process.env, PAWLAROID_CONFIG_DIR: config }, encoding: 'utf8' })
  assert.match(added, /Added the admin account/)
})

test('a Pawlaroid started after the first was killed gets the folders, and stopping one cleanly leaves no lock journal', async (t) => {
  const { config, start } = setUp(t)
  const first = await start()
  await first.listening()
  first.child.kill('SIGKILL')
  await first.exited()

  const second = await start()
  await second.listening()
  second.child.kill('SIGTERM')
  assert.equal(await second.exited(), 0)
  assert.equal(existsSync(join(config, 'pawlaroid.lock-journal')), false)
})
