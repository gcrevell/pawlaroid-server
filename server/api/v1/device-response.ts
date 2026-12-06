export interface DeviceRow {
  id: number
  name: string
  model: string
  created_at: number
  last_seen_at: number
  archived_at: number | null
}

export interface DeviceResponse {
  id: number
  name: string
  model: string
  createdAt: string
  lastSeenAt: string
  archivedAt: string | null
  current: boolean
}

export function deviceResponse(row: DeviceRow, currentDeviceId: number | null): DeviceResponse {
  return {
    id: row.id,
    name: row.name,
    model: row.model,
    createdAt: new Date(row.created_at).toISOString(),
    lastSeenAt: new Date(row.last_seen_at).toISOString(),
    archivedAt: row.archived_at === null ? null : new Date(row.archived_at).toISOString(),
    current: row.id === currentDeviceId,
  }
}
