import { resolve } from 'node:path'

export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  return resolve(env.PAWLAROID_CONFIG_DIR || 'config')
}

export function writableFolderAdvice(dir: string, variable: string): string {
  const user = process.getuid?.()
  return `Pawlaroid runs as user ${user}, so let it write to ${dir}: in Docker, mount a volume there, or a folder user ${user} owns. Or set ${variable} to a folder it can write to.`
}
