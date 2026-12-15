import { Pill } from '@satellite-nebula/preact'
import { Smartphone, Tablet } from 'lucide-preact'
import type { Device } from '../api/types.ts'
import { deviceKind } from './device-kind.ts'
import { addedDate, lastSeen } from './format-dates.ts'

export interface DeviceListProps {
  devices: Device[]
  now: Date
}

export function DeviceList({ devices, now }: DeviceListProps) {
  return (
    <table class="device-list" role="table">
      <caption class="visually-hidden">Your devices</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">Name</th>
          <th scope="col" role="columnheader">Model</th>
          <th scope="col" role="columnheader">Added</th>
          <th scope="col" role="columnheader">Last seen</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {devices.map((device) => {
          const Glyph = deviceKind(device.model) === 'tablet' ? Tablet : Smartphone
          return (
            <tr key={device.id} role="row" class={device.archivedAt === null ? undefined : 'device-list-archived'}>
              <th scope="row" role="rowheader">
                <span class="device-name">
                  <Glyph class="device-icon" />
                  <strong>{device.name}</strong>
                  {device.archivedAt !== null && <Pill>Archived</Pill>}
                </span>
              </th>
              <td role="cell">{device.model}</td>
              <td role="cell">{addedDate(device.createdAt)}</td>
              <td role="cell">{lastSeen(device.lastSeenAt, now)}</td>
            </tr>
          )
        })}
      </tbody>
      <tfoot role="rowgroup">
        <tr role="row">
          <td role="cell" colSpan={4}>Most recently seen first. An archived device is signed out until it signs in again.</td>
        </tr>
      </tfoot>
    </table>
  )
}
