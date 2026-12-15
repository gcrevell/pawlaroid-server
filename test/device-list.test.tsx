import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { render, screen, within } from '@testing-library/preact'
import { Icon } from '../web/components/icon.tsx'
import { DeviceList } from '../web/devices/device-list.tsx'
import type { Device } from '../web/api/types.ts'

const now = new Date('2026-11-28T17:44:00.000Z')
const iphone: Device = { id: 4, name: 'Alex’s iPhone', model: 'iPhone17,1', createdAt: '2026-11-02T09:20:00.000Z', lastSeenAt: '2026-11-28T17:40:00.000Z', archivedAt: null, current: false }
const ipad: Device = { ...iphone, id: 3, name: 'Alex’s iPad', model: 'iPad16,1', archivedAt: '2026-11-20T10:00:00.000Z' }

const drawing = (Glyph: typeof Icon.Phone) => render(<Glyph class="device-icon" />).container.innerHTML
const row = (name: string) => screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr') as HTMLElement

test('the list is a table whose caption is "Your devices", under visually hidden words', () => {
  render(<DeviceList devices={[iphone]} now={now} />)
  const table = screen.getByRole('table', { name: 'Your devices' })
  assert.equal(table.querySelector('caption')?.className, 'visually-hidden')
})

test('the columns are Name, Model, Added and Last seen, and each device’s name is its row header', () => {
  render(<DeviceList devices={[iphone, ipad]} now={now} />)
  assert.deepEqual(screen.getAllByRole('columnheader').map((header) => header.textContent), ['Name', 'Model', 'Added', 'Last seen'])
  assert.deepEqual(screen.getAllByRole('rowheader').map((header) => header.textContent), ['Alex’s iPhone', 'Alex’s iPadArchived'])
})

test('the table sets its own roles, since Safari drops them when CSS changes the display', () => {
  const { container } = render(<DeviceList devices={[iphone, ipad]} now={now} />)
  const roles = (selector: string) => [...container.querySelectorAll(selector)].map((element) => element.getAttribute('role'))
  assert.deepEqual(roles('table'), ['table'])
  assert.deepEqual(roles('thead, tbody, tfoot'), ['rowgroup', 'rowgroup', 'rowgroup'])
  assert.deepEqual(roles('tr'), ['row', 'row', 'row', 'row'])
  assert.deepEqual(roles('thead th'), ['columnheader', 'columnheader', 'columnheader', 'columnheader'])
  assert.deepEqual(roles('tbody th'), ['rowheader', 'rowheader'])
  assert.deepEqual(roles('tbody td, tfoot td'), ['cell', 'cell', 'cell', 'cell', 'cell', 'cell', 'cell'])
})

test('the rows keep the order the devices came in', () => {
  render(<DeviceList devices={[ipad, iphone]} now={now} />)
  assert.deepEqual(screen.getAllByRole('rowheader').map((header) => header.textContent), ['Alex’s iPadArchived', 'Alex’s iPhone'])
})

test('a row shows the model identifier as it was sent, when it was added and when it was last seen', () => {
  render(<DeviceList devices={[iphone]} now={now} />)
  const cells = within(row('Alex’s iPhone')).getAllByRole('cell').map((cell) => cell.textContent)
  assert.deepEqual(cells, ['iPhone17,1', 'Nov 2, 2026', '4 minutes ago'])
})

test('last seen counts from now', () => {
  const { rerender } = render(<DeviceList devices={[iphone]} now={now} />)
  assert.ok(screen.getByText('4 minutes ago'))
  rerender(<DeviceList devices={[iphone]} now={new Date('2026-11-28T17:50:00.000Z')} />)
  assert.ok(screen.getByText('10 minutes ago'))
})

test('a phone gets the phone icon and an iPad gets the tablet icon, both hidden from screen readers', () => {
  render(<DeviceList devices={[iphone, ipad]} now={now} />)
  const icon = (name: string) => row(name).querySelector('th svg')
  assert.equal(icon('Alex’s iPhone')?.outerHTML, drawing(Icon.Phone))
  assert.equal(icon('Alex’s iPad')?.outerHTML, drawing(Icon.Tablet))
  assert.equal(icon('Alex’s iPad')?.getAttribute('aria-hidden'), 'true')
})

test('an archived device is marked with an Archived pill and a class that grays it, and an active one is not', () => {
  render(<DeviceList devices={[iphone, ipad]} now={now} />)
  assert.ok(within(row('Alex’s iPad')).getByText('Archived').classList.contains('pill--neutral'))
  assert.ok(row('Alex’s iPad').classList.contains('device-list-archived'))
  assert.ok(within(row('Alex’s iPhone')).queryByText('Archived') === null)
  assert.ok(!row('Alex’s iPhone').classList.contains('device-list-archived'))
})

test('the note is the table’s last row', () => {
  const { container } = render(<DeviceList devices={[iphone]} now={now} />)
  const note = container.querySelector('tfoot td')
  assert.equal(note?.textContent, 'Most recently seen first. An archived device is signed out until it signs in again.')
  assert.equal(note?.getAttribute('colspan'), '4')
})

test('no devices is an empty table, with its note', () => {
  render(<DeviceList devices={[]} now={now} />)
  assert.equal(screen.getAllByRole('row').length, 2)
  assert.ok(screen.queryByRole('rowheader') === null)
})
