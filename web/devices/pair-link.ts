export function pairLink(origin: string, code: string): string {
  const url = URL.parse(origin)
  if (url?.protocol === 'http:' || url?.protocol === 'https:') {
    return `pupload://pair?server=${encodeURIComponent(url.origin)}&code=${encodeURIComponent(code)}`
  }
  throw new Error(`pairLink needs the address people open Pupload at, like "https://pupload.example.com", and got ${JSON.stringify(origin)}.`)
}
