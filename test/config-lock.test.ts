import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { runServer } from './helpers/run-server.ts'

test('a second Pawlaroid on the same folders is refused before it touches anything, and add-admin still works', async (t) => {
  const { config, photos, start } = runServer(t)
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

test('a Pawlaroid started after the first was killed gets the folders', async (t) => {
  const { start } = runServer(t)
  const first = await start()
  await first.listening()
  first.child.kill('SIGKILL')
  await first.exited()

  const second = await start()
  await second.listening()
  second.child.kill('SIGTERM')
  assert.equal(await second.exited(), 0)
})

test('a lock file that cannot really be locked is refused, and the message names it', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, async (t) => {
  const refusal = async (prepare: (file: string) => void) => {
    const { config, start } = runServer(t)
    mkdirSync(config)
    prepare(join(config, 'pawlaroid.lock'))
    try {
      const server = await start()
      assert.equal(await server.exited(), 1)
      return server.output().replaceAll(config, '<config>')
    } finally {
      chmodSync(config, 0o700)
    }
  }
  const message = /^Pawlaroid didn't start\. Couldn't lock <config>\/pawlaroid\.lock\. .* If the disk is full, free some space\. Otherwise, move pawlaroid\.lock away, and Pawlaroid will make a new one\.\n$/s

  assert.match(await refusal((file) => writeFileSync(file, '', { mode: 0o444 })), message)
  assert.match(await refusal((file) => writeFileSync(file, 'my own text '.repeat(100))), message)
  assert.match(await refusal((file) => mkdirSync(file)), message)
  // Moving the lock file away takes a folder that can be written.
  assert.match(await refusal((file) => { writeFileSync(file, ''); chmodSync(dirname(file), 0o500) }), /^Pawlaroid didn't start\. Couldn't open the config folder <config>\. .* let it write to <config>/s)
})
