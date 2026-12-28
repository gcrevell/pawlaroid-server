import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { openDatabase } from '../server/db/open-database.ts'
import { reservePath } from '../server/photos/reserve-path.ts'
import { addAsset, addAssetFile, type AssetFileOptions } from './helpers/add-asset.ts'

const alex = 1
const month = '1/1970/01'

const still: AssetFileOptions = { type: 'photo', originalFilename: 'IMG_1234.HEIC', uti: 'public.heic' }
const video: AssetFileOptions = { type: 'pairedVideo', originalFilename: 'IMG_1234.MOV', uti: 'com.apple.quicktime-movie' }
const edited: AssetFileOptions = { type: 'fullSizePhoto', originalFilename: 'FullSizeRender.HEIC', uti: 'public.heic' }
const edits: AssetFileOptions = { type: 'adjustmentData', originalFilename: 'Adjustments.plist', uti: 'com.apple.property-list' }

function setUp(t: TestContext) {
  const db = openDatabase(':memory:')
  const dir = mkdtempSync(join(tmpdir(), 'pawlaroid-reserve-'))
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.exec(`INSERT INTO users (id, username, created_at) VALUES (${alex}, 'alex', 0)`)
  mkdirSync(join(dir, month), { recursive: true })

  const addPhoto = (originalFilename = 'IMG_1234.HEIC') => addAsset(db, alex, { originalFilename })
  const reserve = (assetId: number, file: AssetFileOptions) => reservePath(db, dir, addAssetFile(db, assetId, file))
  return { db, dir, addPhoto, reserve }
}

function pathBase(db: DatabaseSync, assetId: number): unknown {
  return db.prepare('SELECT path_base FROM assets WHERE id = ?').get(assetId)?.path_base
}

test('two photos with the same name and month get a path each, and case makes no difference', (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  const photos = [addPhoto('IMG_1234.HEIC'), addPhoto('IMG_1234.HEIC'), addPhoto('img_1234.heic')]
  assert.deepEqual(photos.map((id) => reserve(id, still)), [`${month}/IMG_1234.HEIC`, `${month}/IMG_1234-2.HEIC`, `${month}/img_1234-3.HEIC`])
  assert.deepEqual(photos.map((id) => pathBase(db, id)), [`${month}/IMG_1234`, `${month}/IMG_1234-2`, `${month}/img_1234-3`])
})

test('a base is taken even when its asset has no file with the same extension', (t) => {
  const { addPhoto, reserve } = setUp(t)
  reserve(addPhoto(), video)
  assert.equal(reserve(addPhoto(), still), `${month}/IMG_1234-2.HEIC`)
})

test('the files of a Live Photo stay together, also when its base got a number', (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  const [first, second] = [addPhoto(), addPhoto()]
  assert.deepEqual([first, second].map((id) => reserve(id, still)), [`${month}/IMG_1234.HEIC`, `${month}/IMG_1234-2.HEIC`])
  assert.deepEqual([second, first].map((id) => reserve(id, video)), [`${month}/IMG_1234-2.MOV`, `${month}/IMG_1234.MOV`])
  assert.equal(pathBase(db, second), `${month}/IMG_1234-2`)
})

test('a changed template moves new photos only', (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  const [before, after] = [addPhoto(), addPhoto()]
  reserve(before, still)
  db.prepare(`INSERT INTO settings (user_id, key, value, updated_at) VALUES (NULL, 'photo_path', ?, 0)`).run(JSON.stringify('{USER_NAME}/{FILENAME}'))
  assert.equal(reserve(before, video), `${month}/IMG_1234.MOV`)
  assert.equal(reserve(after, still), 'alex/IMG_1234.HEIC')
})

test('a later file that clashes gets its own number, and its base stays', (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  const photo = addPhoto()
  reserve(photo, still)
  reserve(addPhoto('IMG_1234_edited.HEIC'), still)
  reserve(addPhoto('IMG_1234_edited-2.HEIC'), edits)

  assert.equal(reserve(photo, edited), `${month}/IMG_1234_edited-3.HEIC`)
  assert.equal(reserve(photo, edits), `${month}/IMG_1234.AAE`)
  assert.equal(reserve(photo, { ...edits, sha256: Buffer.alloc(32, 2) }), `${month}/IMG_1234_edited-3.AAE`)
  assert.equal(pathBase(db, photo), `${month}/IMG_1234`)
})

test("a first file whose path is another photo's later file moves its base", (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  const photo = addPhoto()
  reserve(photo, still)
  reserve(photo, edited)
  const namedLikeAnEdit = addPhoto('IMG_1234_edited.HEIC')
  assert.equal(reserve(namedLikeAnEdit, still), `${month}/IMG_1234_edited-2.HEIC`)
  assert.equal(pathBase(db, namedLikeAnEdit), `${month}/IMG_1234_edited-2`)
})

test("a later file never takes another photo's name, whatever its extension", (t) => {
  const { addPhoto, reserve } = setUp(t)
  const [photo, other] = [addPhoto(), addPhoto('IMG_1234_edited-2.HEIC')]
  assert.equal(reserve(photo, still), `${month}/IMG_1234.HEIC`)
  assert.equal(reserve(other, still), `${month}/IMG_1234_edited-2.HEIC`)
  assert.equal(reserve(photo, edits), `${month}/IMG_1234.AAE`)
  assert.equal(reserve(photo, { ...edits, sha256: Buffer.alloc(32, 2) }), `${month}/IMG_1234_edited-3.AAE`)
  assert.equal(reserve(other, edits), `${month}/IMG_1234_edited-2.AAE`)
})

test("a new base is never the name of another photo's file, whatever its extension", (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  const [photo, other] = [addPhoto(), addPhoto('img_1234_edited-2.heic')]
  reserve(photo, still)
  reserve(photo, edits)
  assert.equal(reserve(photo, { ...edits, sha256: Buffer.alloc(32, 2) }), `${month}/IMG_1234_edited-2.AAE`)
  assert.equal(reserve(other, still), `${month}/img_1234_edited-2-2.HEIC`)
  assert.equal(pathBase(db, other), `${month}/img_1234_edited-2-2`)
})

test("a first file that is an edit takes neither another photo's name nor its base", (t) => {
  const { db, addPhoto, reserve } = setUp(t)
  reserve(addPhoto('IMG_1234_edited.MOV'), video)
  const photo = addPhoto()
  assert.equal(reserve(photo, edited), `${month}/IMG_1234-2_edited.HEIC`)
  assert.equal(pathBase(db, photo), `${month}/IMG_1234-2`)
  assert.equal(reserve(addPhoto('IMG_1234-2_edited.HEIC'), video), `${month}/IMG_1234-2_edited-2.MOV`)
})

test('a base is taken whether its photo or its edit came first', (t) => {
  const { addPhoto, reserve } = setUp(t)
  reserve(addPhoto(), still)
  assert.equal(reserve(addPhoto(), edited), `${month}/IMG_1234-2_edited.HEIC`)
  reserve(addPhoto('IMG_5678.HEIC'), edited)
  assert.equal(reserve(addPhoto('IMG_5678.HEIC'), still), `${month}/IMG_5678-2.HEIC`)
})

test('a longer name with a period in it is another name', (t) => {
  const { addPhoto, reserve } = setUp(t)
  reserve(addPhoto('IMG_1234.old.HEIC'), still)
  assert.equal(reserve(addPhoto(), still), `${month}/IMG_1234.HEIC`)
})

test("anything on disk that Pawlaroid doesn't know is stepped over", (t) => {
  const { db, dir, addPhoto, reserve } = setUp(t)
  writeFileSync(join(dir, month, 'IMG_1234.HEIC'), 'a file')
  mkdirSync(join(dir, month, 'IMG_1234-2.HEIC'))
  symlinkSync('nowhere', join(dir, month, 'IMG_1234-3.HEIC'))
  writeFileSync(join(dir, month, 'IMG_1234-4.MOV'), 'a file')

  const photo = addPhoto()
  assert.equal(reserve(photo, still), `${month}/IMG_1234-4.HEIC`)
  assert.equal(pathBase(db, photo), `${month}/IMG_1234-4`)
  assert.equal(reserve(photo, video), `${month}/IMG_1234-4-2.MOV`)
})

test("a name whose metadata file is already there is stepped over, because it's about another photo", (t) => {
  const { db, dir, addPhoto, reserve } = setUp(t)
  writeFileSync(join(dir, month, 'IMG_1234.CR2'), 'a photo from a camera')
  writeFileSync(join(dir, month, 'IMG_1234.xmp'), 'its metadata')
  const photo = addPhoto()
  assert.equal(reserve(photo, still), `${month}/IMG_1234-2.HEIC`)
  assert.equal(pathBase(db, photo), `${month}/IMG_1234-2`)
  writeFileSync(join(dir, month, 'IMG_1234-2.xmp'), "the photo's own metadata")
  assert.equal(reserve(photo, video), `${month}/IMG_1234-2.MOV`)

  for (const name of ['IMG_1234-3.HEIC.xmp', 'IMG_1234-4.json', 'IMG_1234-5.MOV.json']) writeFileSync(join(dir, month, name), 'its metadata')
  const next = addPhoto()
  assert.equal(reserve(next, still), `${month}/IMG_1234-5.HEIC`)
  assert.equal(reserve(next, video), `${month}/IMG_1234-5-2.MOV`)
})

test('reserving twice gives the same path, even once the file is there', (t) => {
  const { db, dir, addPhoto } = setUp(t)
  const file = addAssetFile(db, addPhoto(), still)
  const path = reservePath(db, dir, file)
  writeFileSync(join(dir, path), 'photo')
  assert.equal(reservePath(db, dir, file), path)
})

test('an error halfway is thrown, and leaves nothing reserved', (t) => {
  const { db, dir, addPhoto } = setUp(t)
  const photo = addPhoto()
  const file = addAssetFile(db, photo, still)
  db.exec(`CREATE TRIGGER refuse BEFORE UPDATE OF path ON asset_files BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: other.name'); END`)
  assert.throws(() => reservePath(db, dir, file), /other\.name/)
  assert.equal(pathBase(db, photo), null)

  db.exec('DROP TRIGGER refuse')
  assert.equal(reservePath(db, dir, file), `${month}/IMG_1234.HEIC`)
})
