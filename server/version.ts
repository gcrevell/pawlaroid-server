export function serverVersion(env: NodeJS.ProcessEnv = process.env): string {
  return env.PAWLAROID_VERSION || 'dev'
}
