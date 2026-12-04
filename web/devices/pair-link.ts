export function pairLink(origin: string, code: string): string {
  const server = encodeURIComponent(new URL(origin).origin)
  return `pupload://pair?server=${server}&code=${code}`
}
