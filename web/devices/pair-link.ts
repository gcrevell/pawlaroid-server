export function pairLink(origin: string, code: string): string {
  const url = URL.parse(origin)
  if (url?.protocol === 'http:' || url?.protocol === 'https:') {
    return `pawlaroid://pair?server=${encodeURIComponent(url.origin)}&code=${encodeURIComponent(code)}`
  }
  throw new Error(`pairLink needs the address people open Pawlaroid at, like "https://pawlaroid.example.com", and got ${JSON.stringify(origin)}.`)
}
