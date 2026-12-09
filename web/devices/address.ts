export interface PairingAddress {
  origin: string
  from: 'publicUrl' | 'page'
  problem: 'localhost' | 'plain-http' | null
}

export function pairingAddress(pageOrigin: string, publicUrl: string | null): PairingAddress {
  const from = publicUrl === null ? 'page' : 'publicUrl'
  const { origin, protocol, hostname } = publicUrl === null
    ? urlOf(pageOrigin, 'pageOrigin', 'http://192.168.1.20:7875')
    : urlOf(publicUrl, 'publicUrl', 'https://pawlaroid.example.com')
  if (isLocalhost(hostname)) return { origin, from, problem: 'localhost' }
  if (protocol === 'http:' && !isLanHost(hostname)) return { origin, from, problem: 'plain-http' }
  return { origin, from, problem: null }
}

export function isLanHost(hostname: string): boolean {
  const host = normalized(hostname)
  if (host.includes(':')) return isLanIPv6(host)
  const octets = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)?.slice(1).map(Number)
  if (octets) return isLanIPv4(octets[0], octets[1])
  return host.endsWith('.local') || !host.includes('.')
}

function urlOf(address: string, argument: string, example: string): URL {
  const url = URL.parse(address)
  if (url?.protocol === 'http:' || url?.protocol === 'https:') return url
  throw new Error(`pairingAddress needs ${argument} to be an http or https address like "${example}", and got ${JSON.stringify(address)}.`)
}

function normalized(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '')
}

function isLocalhost(hostname: string): boolean {
  const host = normalized(hostname)
  return host === 'localhost' || host.endsWith('.localhost')
    || host === '0.0.0.0' || host === '[::]' || host === '[::1]'
    || /^127\.\d+\.\d+\.\d+$/.test(host) || /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(host)
}

function isLanIPv4(first: number, second: number): boolean {
  return first === 10
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254)
}

function isLanIPv6(hostname: string): boolean {
  const firstGroup = parseInt(hostname.replace('[', '').split(':')[0] || '0', 16)
  return (firstGroup & 0xfe00) === 0xfc00 || (firstGroup & 0xffc0) === 0xfe80
}
