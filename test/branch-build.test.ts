import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, test } from 'node:test'
import { branchSlug, imageRunNumber, imageTag, versionsToDelete, type PackageVersion } from '../scripts/branch-build.ts'

const script = join(import.meta.dirname, '..', 'scripts', 'branch-build.ts')

const versions: PackageVersion[] = [
  { id: 1, tags: ['branch-foo-3'] },
  { id: 2, tags: ['branch-foo-4'] },
  { id: 3, tags: ['branch-foo-5'] },
  { id: 4, tags: ['branch-foo-bar-2'] },
  { id: 5, tags: ['2026.12.1', 'latest'] },
  { id: 6, tags: ['branch-foo-1', '2026.12.1'] },
  { id: 7, tags: [] },
  { id: 8, tags: ['branch-foo-2', 'branch-foo-6'] },
]

const ids = (list: PackageVersion[]) => list.map((version) => version.id)

// The same cases as Deadfront's test, and home-ansible's copy of the rule has to give the same answers.
test('a branch slug is lowercase, with anything a tag cannot hold turned into -', () => {
  const slugs = { 'fix/7-plus-in-branch-names': 'fix-7-plus-in-branch-names', ' Feat/Thing+More ': 'feat-thing-more', 'a.b_c-d': 'a.b_c-d', 'café ☕': 'caf---' }
  for (const [branch, slug] of Object.entries(slugs)) assert.equal(branchSlug(branch), slug)
})

test('an image tag is branch-<slug>-<run>', () => {
  assert.equal(imageTag('fix/live-logs', 42), 'branch-fix-live-logs-42')
  for (const branch of [undefined, '', '  ']) assert.throws(() => imageTag(branch, 1), /--branch needs a branch name/)
  for (const run of [0, -1, 1.5, NaN]) assert.throws(() => imageTag('main', run), /--run needs a positive integer/)
  assert.throws(() => imageTag('x'.repeat(120), 1), /is 129 characters, over Docker's 128/)
})

test("only the branch's own tags carry a run number", () => {
  assert.equal(imageRunNumber('branch-feat-thing-7', 'Feat/Thing'), 7)
  for (const tag of ['branch-foo-bar-3', 'branch-foo-03', 'branch-foo-', '2026.12.3', 'latest']) assert.equal(imageRunNumber(tag, 'foo'), null)
})

test("only the branch's builds are deleted, and only below the run when there is one", () => {
  assert.deepEqual(ids(versionsToDelete(versions, 'foo', 5)), [1, 2])
  assert.deepEqual(ids(versionsToDelete(versions, 'foo')), [1, 2, 3, 8])
  assert.deepEqual(ids(versionsToDelete(versions, 'foo-bar')), [4])
})

// The script runs `gh`, so these put a stand-in first on PATH.
const dir = mkdtempSync(join(tmpdir(), 'pawlaroid-branch-build-'))
const calls = join(dir, 'calls')
after(() => rmSync(dir, { recursive: true, force: true }))

writeFileSync(join(dir, 'versions.json'), JSON.stringify([versions.map(({ id, tags }) => ({ id, metadata: { container: { tags } } }))]))
writeFileSync(join(dir, 'gh'), `#!/bin/sh
echo "$*" >> "${calls}"
case "$*" in
  *"-X DELETE"*"/$FAKE_GH_BREAK") echo "gh: Forbidden (HTTP 403)" >&2; exit 1 ;;
  *"-X DELETE"*"/$FAKE_GH_REFUSE") echo "gh: You cannot delete the last tagged version of a package. (HTTP 400)" >&2; exit 1 ;;
  *"/pulls/"*) echo "$FAKE_GH_PR_STATE" ;;
  *"--paginate"*) cat "${dir}/versions.json" ;;
esac
`)
chmodSync(join(dir, 'gh'), 0o755)

function run(args: string[], env: Record<string, string> = {}) {
  writeFileSync(calls, '')
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}${delimiter}${process.env.PATH ?? ''}`,
      GITHUB_REPOSITORY: 'gcrevell/pawlaroid-server',
      FAKE_GH_PR_STATE: 'open',
      FAKE_GH_BREAK: 'none',
      FAKE_GH_REFUSE: 'none',
      ...env,
    },
  })
  const deleted = readFileSync(calls, 'utf8').split('\n').filter((call) => call.includes('-X DELETE')).map((call) => Number(call.split('/').pop()))
  return { status, stdout, stderr, deleted }
}

const prune = ['--prune', '--branch', 'foo', '--run', '5', '--pr', '7']

test('--image-tag prints the tag and nothing else', () => {
  assert.deepEqual(run(['--image-tag', '--branch', 'Fix/Thing', '--run', '12']), { status: 0, stdout: 'branch-fix-thing-12\n', stderr: '', deleted: [] })
})

test("--delete removes all of the branch's images", () => {
  assert.deepEqual(run(['--delete', '--branch', 'foo']).deleted, [1, 2, 3, 8])
  assert.match(readFileSync(calls, 'utf8'), /users\/gcrevell\/packages\/container\/pawlaroid-server\/versions\?per_page=100/)
  assert.deepEqual(run(['--delete', '--branch', 'foo', '--dry-run']).deleted, [])
})

test("--prune keeps this run's image while the pull request is open", () => {
  assert.deepEqual(run(prune).deleted, [1, 2])
  assert.deepEqual(run(prune, { FAKE_GH_PR_STATE: 'closed' }).deleted, [1, 2, 3, 8])
})

test("an image GHCR won't delete is kept, and any other failure fails the job", () => {
  const refused = run(['--delete', '--branch', 'foo'], { FAKE_GH_REFUSE: '2' })
  assert.equal(refused.status, 0)
  assert.match(refused.stderr, /kept pawlaroid-server:branch-foo-4: GHCR refused/)
  assert.deepEqual(refused.deleted, [1, 2, 3, 8])
  assert.equal(run(['--delete', '--branch', 'foo'], { FAKE_GH_BREAK: '2' }).status, 1)
})

test('a missing argument is refused, saying what to pass', () => {
  assert.match(run([]).stderr, /pass one of --image-tag, --prune or --delete/)
  assert.match(run(['--delete']).stderr, /--branch needs a branch name/)
  assert.match(run(['--prune', '--branch', 'foo', '--run', '3']).stderr, /--pr needs the pull request number/)
})
