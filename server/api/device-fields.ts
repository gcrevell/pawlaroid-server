import { HttpError } from './http-error.ts'
import { stringFields } from './string-fields.ts'

export interface DeviceFields {
  installId: string
  name: string
  model: string
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function deviceFields(body: Record<string, unknown>): DeviceFields {
  const { device } = body
  if (typeof device !== 'object' || device === null || Array.isArray(device)) {
    throw new HttpError(400, 'Send device as an object with installId, name and model.')
  }
  const fields = stringFields(device as Record<string, unknown>, ['installId', 'name', 'model'])
  if (!uuid.test(fields.installId)) throw new HttpError(400, 'A device installId is a UUID, like 123e4567-e89b-12d3-a456-426614174000.')
  const name = fields.name.trim()
  if (!isOneTo64Characters(name)) throw new HttpError(400, 'A device name is 1 to 64 characters, not counting spaces around it.')
  if (!isOneTo64Characters(fields.model)) throw new HttpError(400, 'A device model is 1 to 64 characters.')
  return { installId: fields.installId.toLowerCase(), name, model: fields.model }
}

function isOneTo64Characters(text: string): boolean {
  const length = [...text].length
  return length >= 1 && length <= 64
}
