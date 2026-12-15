import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { mock, test } from 'node:test'
import { fireEvent, render, screen } from '@testing-library/preact'
import { Plus, TabletSmartphone } from 'lucide-preact'
import { NoDevices } from '../web/devices/no-devices.tsx'

const draw = (props: Partial<Parameters<typeof NoDevices>[0]> = {}) =>
  render(<NoDevices username="alex" onPair={() => {}} pairDisabled={false} {...props} />)

test('the prompt has an icon tile hidden from screen readers, with the phone-and-tablet icon', () => {
  const { container } = draw()
  const tile = container.querySelector('.no-devices-tile')
  assert.equal(tile?.getAttribute('aria-hidden'), 'true')
  assert.equal(tile?.innerHTML, render(<TabletSmartphone />).container.innerHTML)
})

test('"No devices yet" is an h2 that names the prompt', () => {
  draw()
  const heading = screen.getByRole('heading', { level: 2, name: 'No devices yet' })
  assert.ok(screen.getByRole('region', { name: 'No devices yet' }).contains(heading))
})

test('the line says what a device is, and names the user', () => {
  draw()
  assert.equal(
    screen.getByText(/A device is an iPhone/).textContent,
    'A device is an iPhone or iPad with the Pawlaroid app, backing up its photos to this server as alex. Pair one by scanning a code with its camera.',
  )
  draw({ username: 'sam' })
  assert.ok(screen.getByText(/to this server as sam\./))
})

test('Pair a device is a primary button with a plus before its text, and pressing it calls onPair once', () => {
  const onPair = mock.fn()
  draw({ onPair })
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Pair a device' })
  assert.ok(button.classList.contains('button--primary'))
  assert.equal(button.firstElementChild?.innerHTML, render(<Plus />).container.querySelector('svg')?.innerHTML)
  assert.equal(button.disabled, false)
  fireEvent.click(button)
  assert.equal(onPair.mock.callCount(), 1)
})

test('pairDisabled turns the button off, and pressing it calls nothing', () => {
  const onPair = mock.fn()
  draw({ onPair, pairDisabled: true })
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Pair a device' })
  assert.equal(button.disabled, true)
  fireEvent.click(button)
  assert.equal(onPair.mock.callCount(), 0)
})
