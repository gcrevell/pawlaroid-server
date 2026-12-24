import type { Device, Info, PairingCode, PairingCodeStatus, SettingKey, SettingsResponse, SettingValue, User } from './types.ts'

export class ApiError extends Error {}
export class UnreachableError extends ApiError {}

const problem = 'Pawlaroid had a problem. Try again.'
const pairingCodeLifetime = 3 * 60 * 1000

export async function getMe(signal?: AbortSignal): Promise<User> {
  return (await get<{ user: User }>('/api/v1/me', signal)).user
}

export function getInfo(signal?: AbortSignal): Promise<Info> {
  return get<Info>('/api/v1/info', signal)
}

export function getSettings(signal?: AbortSignal): Promise<SettingsResponse> {
  return get<SettingsResponse>('/api/v1/settings', signal)
}

export async function saveSetting(key: SettingKey, value: SettingValue, signal?: AbortSignal): Promise<SettingsResponse> {
  const { body } = await send<SettingsResponse>('/api/v1/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: [{ key, value }] }),
    signal,
  })
  return body
}

export async function getDevices(signal?: AbortSignal): Promise<Device[]> {
  return (await get<{ devices: Device[] }>('/api/v1/devices', signal)).devices
}

export async function createPairingCode(signal?: AbortSignal): Promise<{ code: PairingCode; deadline: number }> {
  const { body: code, response } = await send<PairingCode>('/api/v1/pairing-codes', { method: 'POST', signal })
  const serverNow = Date.parse(response.headers.get('Date') ?? '')
  const fromHeader = Date.parse(code.expiresAt) - serverNow
  const timeLeft = fromHeader > 0 ? Math.min(fromHeader, pairingCodeLifetime) : pairingCodeLifetime
  return { code, deadline: Date.now() + timeLeft }
}

export function getPairingCode(id: string, signal?: AbortSignal): Promise<PairingCodeStatus> {
  return get<PairingCodeStatus>(`/api/v1/pairing-codes/${encodeURIComponent(id)}`, signal)
}

async function get<T>(path: string, signal: AbortSignal | undefined): Promise<T> {
  return (await send<T>(path, { signal })).body
}

async function send<T>(path: string, init: RequestInit): Promise<{ body: T; response: Response }> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (err) {
    throw isAbort(err) ? err : new UnreachableError("Couldn't reach Pawlaroid. Check your connection and try again.")
  }
  if (response.status === 401) {
    location.assign('/auth/login')
    return new Promise<never>(() => {})
  }
  const body: unknown = await response.json().catch((err: unknown) => {
    if (isAbort(err)) throw err
    return undefined
  })
  if (!response.ok) throw new ApiError(errorOf(body))
  if (typeof body !== 'object' || body === null) throw new ApiError(problem)
  return { body: body as T, response }
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

function errorOf(body: unknown): string {
  const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined
  return typeof error === 'string' && error !== '' ? error : problem
}
