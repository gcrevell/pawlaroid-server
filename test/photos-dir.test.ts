import { strict as assert } from 'node:assert'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { incomingDir, openPhotosDir, photosDir } from '../server/photos/photos-dir.ts'
import { PhotosDirError } from '../server/photos/photos-dir-error.ts'

const root = mkdtempSync(join(tmpdir(), 'pawlaroid-photos-'))
after(() => rmSync(root, { recursive: true, force: true }))

function folderWithPhoto(name: string): string {
  const dir = join(root, name)
  mkdirSync(dir)
  writeFileSync(join(dir, 'IMG_1234.HEIC'), 'photo')
  return dir
}

test('the photos folder is photos/, or PAWLAROID_PHOTOS_DIR', () => {
  assert.equal(photosDir({}), resolve('photos'))
  assert.equal(photosDir({ PAWLAROID_PHOTOS_DIR: '/photos' }), '/photos')
})

test('a missing photos folder is made, with .incoming/ in it', () => {
  const dir = join(root, 'new', 'photos')
  openPhotosDir(dir)
  assert.deepEqual(readdirSync(dir), ['.incoming'])
  assert.deepEqual(readdirSync(incomingDir(dir)), [])
})

test('.incoming/ is emptied, and nothing outside it is touched', () => {
  const dir = folderWithPhoto('used')
  const elsewhere = folderWithPhoto('elsewhere')
  const incoming = incomingDir(dir)
  mkdirSync(join(incoming, 'folder'), { recursive: true })
  writeFileSync(join(incoming, 'unfinished'), 'half a photo')
  writeFileSync(join(incoming, 'folder', 'unfinished'), 'half a photo')
  symlinkSync(elsewhere, join(incoming, 'link'))
  openPhotosDir(dir)
  assert.deepEqual(readdirSync(incoming), [])
  assert.equal(readFileSync(join(dir, 'IMG_1234.HEIC'), 'utf8'), 'photo')
  assert.equal(readFileSync(join(elsewhere, 'IMG_1234.HEIC'), 'utf8'), 'photo')
})

test('.incoming is refused and left alone when it is a link or a file', () => {
  const isRefused = (err: unknown) => err instanceof PhotosDirError && err.message.includes(`.incoming isn't a folder.`)

  const linked = folderWithPhoto('linked')
  const target = folderWithPhoto('target')
  symlinkSync(target, incomingDir(linked))
  assert.throws(() => openPhotosDir(linked), isRefused)
  assert.deepEqual(readdirSync(target), ['IMG_1234.HEIC'])

  const withFile = folderWithPhoto('with-file')
  writeFileSync(incomingDir(withFile), 'a file')
  assert.throws(() => openPhotosDir(withFile), isRefused)
  assert.equal(readFileSync(incomingDir(withFile), 'utf8'), 'a file')
})

test('a photos folder Pawlaroid cannot write to is refused, even with .incoming/ in it', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, () => {
  const dir = join(root, 'locked')
  openPhotosDir(dir)
  chmodSync(dir, 0o500)
  try {
    assert.throws(
      () => openPhotosDir(dir),
      (err) => err instanceof PhotosDirError && err.message.includes(`so let it write to ${dir}:`) && err.message.endsWith('Or set PAWLAROID_PHOTOS_DIR to a folder it can write to.'),
    )
  } finally {
    chmodSync(dir, 0o700)
  }
})
