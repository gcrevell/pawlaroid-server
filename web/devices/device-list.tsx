import { Icon } from '../components/icon.tsx'
import { Pill } from '../components/pill.tsx'
import type { Device } from '../api/types.ts'
import { deviceKind } from './device-kind.ts'
import { addedDate, lastSeen } from './format-dates.ts'

export interface DeviceListProps {
  devices: Device[]
  now: Date
}

export function DeviceList({ devices, now }: DeviceListProps) {
  return (
    <table class="device-list">
      <caption class="visually-hidden">Your devices</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Model</th>
          <th scope="col">Added</th>
          <th scope="col">Last seen</th>
        </tr>
      </thead>
      <tbody>
        {devices.map((device) => {
          const Glyph = deviceKind(device.model) === 'tablet' ? Icon.Tablet : Icon.Phone
          return (
            <tr key={device.id} class={device.archivedAt === null ? undefined : 'device-list-archived'}>
              <th scope="row">
                <span class="device-name">
                  <Glyph class="device-icon" />
                  <strong>{device.name}</strong>
                  {device.archivedAt !== null && <Pill>Archived</Pill>}
                </span>
              </th>
              <td>{device.model}</td>
              <td>{addedDate(device.createdAt)}</td>
              <td>{lastSeen(device.lastSeenAt, now)}</td>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4}>Most recently seen first. An archived device is signed out until it signs in again.</td>
        </tr>
      </tfoot>
    </table>
  )
}
