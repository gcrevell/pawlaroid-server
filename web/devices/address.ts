export interface PairingAddress {
  origin: string
  from: 'publicUrl' | 'page'
  problem: 'localhost' | 'plain-http' | null
}

const localhostNames = ['localhost', '127.0.0.1', '[::1]']

export function pairingAddress(pageOrigin: string, publicUrl: string | null): PairingAddress {
  const from = publicUrl === null ? 'page' : 'publicUrl'
  const { origin, protocol, hostname } = new URL(publicUrl ?? pageOrigin)
  if (localhostNames.includes(hostname)) return { origin, from, problem: 'localhost' }
  if (protocol === 'http:' && !isLanHost(hostname)) return { origin, from, problem: 'plain-http' }
  return { origin, from, problem: null }
}

export function isLanHost(hostname: string): boolean {
  if (hostname.includes(':')) return isLanIPv6(hostname)
  const octets = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)?.slice(1).map(Number)
  if (octets) return isLanIPv4(octets[0], octets[1])
  return hostname.endsWith('.local') || !hostname.includes('.')
}

function isLanIPv4(first: number, second: number): boolean {
  return first === 10
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254)
}

function isLanIPv6(hostname: string): boolean {
  const firstGroup = parseInt(hostname.replace('[', '').split(':')[0], 16)
  return (firstGroup & 0xfe00) === 0xfc00 || (firstGroup & 0xffc0) === 0xfe80
}
