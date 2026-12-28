import { strict as assert } from 'node:assert'
import fsPromises from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { test, type TestContext } from 'node:test'
import { freeBytes } from '../server/photos/free-bytes.ts'

async function freeOn(t: TestContext, stats: object | Error): Promise<number> {
  t.mock.method(fsPromises, 'statfs', () => stats instanceof Error ? Promise.reject(stats) : Promise.resolve(stats))
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  return freeBytes('/photos')
}

test('the free space is the blocks an ordinary user can use, times the size of a block', async (t) => {
  assert.equal(await freeOn(t, { blocks: 1000, bfree: 90, bavail: 40, frsize: 4096, bsize: 1024 }), 40 * 4096)
})

test('a system without a block size of its own counts in the size it prefers for transfers', async (t) => {
  assert.equal(await freeOn(t, { blocks: 1000, bfree: 90, bavail: 40, frsize: undefined, bsize: 1024 }), 40 * 1024)
})

test('a full disk has no free space', async (t) => {
  assert.equal(await freeOn(t, { blocks: 1000, bfree: 10, bavail: 0, frsize: 4096, bsize: 4096 }), 0)
})

test('a file system that reports no blocks, or fails, is not taken to be full', async (t) => {
  assert.equal(await freeOn(t, { blocks: 0, bfree: 0, bavail: 0, frsize: 4096, bsize: 4096 }), Infinity)
  assert.equal(await freeOn(t, new Error('statfs failed')), Infinity)
})
