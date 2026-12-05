import type { Device, Info, User } from './types.ts'

export class ApiError extends Error {}

const problem = 'Pupload had a problem. Try again.'

export async function getMe(signal?: AbortSignal): Promise<User> {
  return (await get<{ user: User }>('/api/v1/me', signal)).user
}

export function getInfo(signal?: AbortSignal): Promise<Info> {
  return get<Info>('/api/v1/info', signal)
}

export async function getDevices(signal?: AbortSignal): Promise<Device[]> {
  return (await get<{ devices: Device[] }>('/api/v1/devices', signal)).devices
}

async function get<T>(path: string, signal: AbortSignal | undefined): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, { signal })
  } catch (err) {
    throw isAbort(err) ? err : new ApiError("Couldn't reach Pupload. Check your connection and try again.")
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
  return body as T
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

function errorOf(body: unknown): string {
  const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined
  return typeof error === 'string' && error !== '' ? error : problem
}
