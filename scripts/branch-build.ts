/**
 * Names and sweeps a pull request's branch images in GHCR, so a deploy can run an unmerged branch:
 *
 *   node scripts/branch-build.ts --image-tag --branch <name> --run <n>
 *   node scripts/branch-build.ts --prune --branch <name> --run <n> --pr <number>
 *   node scripts/branch-build.ts --delete --branch <name>
 *
 * --dry-run lists what --prune or --delete would delete. They need `gh` and GITHUB_REPOSITORY,
 * and read and delete the package's versions with the token in GH_TOKEN.
 *
 * ci.yml pushes the image under the tag --image-tag prints, then runs --prune to delete the
 * branch's older ones. branch-cleanup.yml runs --delete when the pull request closes. It has no
 * dependencies, so those jobs run it with plain node and no npm ci.
 */
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const PACKAGE = 'pawlaroid-server'

// Docker's own limit on a tag's length.
const MAX_IMAGE_TAG = 128

export interface PackageVersion {
  id: number
  tags: string[]
}

// Lowercase, with everything outside [a-z0-9._-] folded to `-`.
//
// gcrevell/home-ansible applies this same rule to find a branch's newest image, and Deadfront's
// branchSlug is the original. Changing one without the others leaves a deploy looking for tags
// nothing publishes.
export function branchSlug(branch: string | null | undefined): string {
  return (branch ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
}

function imagePrefix(branch: string | null | undefined): string {
  const slug = branchSlug(branch)
  // An unset $BRANCH would otherwise give every branch the same `branch--` prefix.
  if (!slug) throw new Error('--branch needs a branch name -- is BRANCH unset in the workflow?')
  return `branch-${slug}-`
}

function requireRun(run: number): number {
  if (!Number.isSafeInteger(run) || run < 1) {
    throw new Error('--run needs a positive integer -- the workflow passes github.run_number')
  }
  return run
}

export function imageTag(branch: string | null | undefined, run: number): string {
  const tag = `${imagePrefix(branch)}${requireRun(run)}`
  if (tag.length > MAX_IMAGE_TAG) {
    throw new Error(
      `image tag ${tag} is ${tag.length} characters, over Docker's ${MAX_IMAGE_TAG} -- rename the branch to something shorter`,
    )
  }
  return tag
}

// The run number a tag carries for this branch, or null for any other tag. Requiring nothing but
// digits after the prefix is what keeps `branch-foo-` from matching `branch-foo-bar-3`.
export function imageRunNumber(tag: string, branch: string): number | null {
  const prefix = imagePrefix(branch)
  if (!tag.startsWith(prefix)) return null
  const rest = tag.slice(prefix.length)
  return /^[1-9]\d*$/.test(rest) ? Number(rest) : null
}

// A version goes when every tag on it is this branch's and numbered below `below`. One that also
// carries any other tag (a release, `latest`, a newer build) belongs to that tag too, so it stays.
export function versionsToDelete(versions: PackageVersion[], branch: string, below = Infinity): PackageVersion[] {
  return versions.filter((version) => {
    const old = version.tags.filter((tag) => {
      const run = imageRunNumber(tag, branch)
      return run !== null && run < below
    })
    return old.length > 0 && old.length === version.tags.length
  })
}

class GhFailed extends Error {
  readonly output: string

  constructor(args: string[], output: string) {
    super(`gh ${args.join(' ')} failed: ${output.trim()}`)
    this.output = output
  }
}

function gh(args: string[]): string {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string }
    throw new GhFailed(args, `${stdout ?? ''}\n${stderr ?? ''}`)
  }
}

function log(message: string): void {
  console.error(message)
}

function repository(): string {
  const repo = process.env.GITHUB_REPOSITORY
  if (!repo?.includes('/')) throw new Error('GITHUB_REPOSITORY is unset -- set it to <owner>/<repo>, as a workflow does')
  return repo
}

function versionsPath(): string {
  return `users/${repository().split('/')[0]}/packages/container/${PACKAGE}/versions`
}

interface ApiVersion {
  id: number
  metadata?: { container?: { tags?: string[] } }
}

function listVersions(): PackageVersion[] {
  try {
    const pages = JSON.parse(gh(['api', '--paginate', '--slurp', `${versionsPath()}?per_page=100`])) as ApiVersion[][]
    return pages.flat().map((version) => ({ id: version.id, tags: version.metadata?.container?.tags ?? [] }))
  } catch (error) {
    // A branch can close before anything was pushed, so there may be no package at all.
    if (error instanceof GhFailed && error.output.includes('HTTP 404')) return []
    throw error
  }
}

function deleteVersion(version: PackageVersion, name: string): string {
  try {
    gh(['api', '-X', 'DELETE', `${versionsPath()}/${version.id}`])
    return `deleted ${name}`
  } catch (error) {
    if (!(error instanceof GhFailed)) throw error
    if (error.output.includes('HTTP 404')) return `${name} was already gone`
    // GHCR answers 400 when asked to delete a package's last remaining version. Only the status
    // is relied on, and the message is quoted so a refusal for any other reason is readable.
    if (error.output.includes('HTTP 400')) {
      const reason = /gh: (.*) \(HTTP 400\)/.exec(error.output)?.[1] ?? error.output.trim()
      return `kept ${name}: GHCR refused to delete it (${reason}). It does that for a package's last remaining version, so delete this one by hand once the package has another`
    }
    throw error
  }
}

function sweep(branch: string, { below, dryRun }: { below?: number; dryRun: boolean }): void {
  const prefix = imagePrefix(branch)
  const doomed = versionsToDelete(listVersions(), branch, below)
  if (doomed.length === 0) log(`nothing to delete under ${prefix}`)
  for (const version of doomed) {
    const name = version.tags.map((tag) => `${PACKAGE}:${tag}`).join(', ')
    log(dryRun ? `would delete ${name}` : deleteVersion(version, name))
  }
}

// Status checks aren't required to merge, so a PR can close while a run's checks are still going.
// Cleanup would then run before this run pushes its image, so a closed PR's image is deleted here
// instead of being left behind.
function prune({ branch, run, pr, dryRun }: { branch: string; run: number; pr: number; dryRun: boolean }): void {
  imagePrefix(branch)
  requireRun(run)
  if (!Number.isSafeInteger(pr) || pr < 1) {
    throw new Error('--pr needs the pull request number -- the workflow passes github.event.pull_request.number')
  }
  const state = gh(['api', `repos/${repository()}/pulls/${pr}`, '--jq', '.state']).trim()
  if (state === 'open') {
    sweep(branch, { below: run, dryRun })
  } else {
    log(`pull request #${pr} is ${state} -- deleting all of its images instead of pruning`)
    sweep(branch, { dryRun })
  }
}

function positive(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d*$/.test(value) ? Number(value) : NaN
}

function main(): void {
  const { values } = parseArgs({
    options: {
      'image-tag': { type: 'boolean' },
      prune: { type: 'boolean' },
      delete: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      branch: { type: 'string' },
      run: { type: 'string' },
      pr: { type: 'string' },
    },
  })
  const branch = values.branch ?? ''
  const dryRun = values['dry-run'] ?? false

  if (values['image-tag']) {
    console.log(imageTag(branch, positive(values.run)))
  } else if (values.prune) {
    prune({ branch, run: positive(values.run), pr: positive(values.pr), dryRun })
  } else if (values.delete) {
    sweep(branch, { dryRun })
  } else {
    throw new Error('pass one of --image-tag, --prune or --delete')
  }
}

if (import.meta.main) {
  try {
    main()
  } catch (error) {
    console.error(`branch-build: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
