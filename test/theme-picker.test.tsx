import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { ThemePicker } from '../web/components/theme-picker.tsx'

const root = document.documentElement

beforeEach(() => {
  delete root.dataset.theme
  localStorage.clear()
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
})

function renderPicker(theme?: string) {
  if (theme !== undefined) root.dataset.theme = theme
  render(<><ThemePicker /><button type="button">Outside</button></>)
  return {
    trigger: screen.getByRole('button', { name: /^Theme:/ }),
    outside: screen.getByRole('button', { name: 'Outside' }),
    auto: screen.getByRole<HTMLButtonElement>('button', { name: 'Auto' }),
    light: screen.getByRole<HTMLButtonElement>('button', { name: 'Light' }),
    dark: screen.getByRole<HTMLButtonElement>('button', { name: 'Dark' }),
  }
}

function open(trigger: HTMLElement) {
  fireEvent.click(trigger)
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
}

test('the ThemePicker trigger is named for the current theme, and says whether the options are open', () => {
  const { trigger } = renderPicker()
  assert.ok(screen.getByRole('button', { name: 'Theme: Auto' }) === trigger)
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
  fireEvent.click(trigger)
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
  fireEvent.click(trigger)
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
})

for (const [theme, name] of [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']] as const) {
  test(`the ThemePicker presses the ${name} option when the page's theme is ${theme}`, () => {
    const options = renderPicker(theme === 'auto' ? undefined : theme)
    const pressed = [options.auto, options.light, options.dark].filter((option) => option.getAttribute('aria-pressed') === 'true')
    assert.deepEqual(pressed.map((option) => option.value), [theme])
    assert.ok(screen.getByRole('button', { name: `Theme: ${name}` }) === options.trigger)
  })
}

test('opening the ThemePicker focuses the pressed option', () => {
  const { trigger, dark } = renderPicker('dark')
  open(trigger)
  assert.ok(document.activeElement === dark)
})

for (const [theme, name] of [['light', 'Light'], ['dark', 'Dark']] as const) {
  test(`picking ${name} sets and saves it, then closes 200 ms later with focus on the trigger`, async () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const options = renderPicker()
    open(options.trigger)
    fireEvent.click(options[theme])
    assert.equal(root.dataset.theme, theme)
    assert.equal(localStorage.getItem('pawlaroid-theme'), theme)
    assert.equal(options[theme].getAttribute('aria-pressed'), 'true')
    assert.ok(screen.getByRole('button', { name: `Theme: ${name}` }) === options.trigger)
    await act(() => { mock.timers.tick(199) })
    assert.equal(options.trigger.getAttribute('aria-expanded'), 'true')
    await act(() => { mock.timers.tick(1) })
    assert.equal(options.trigger.getAttribute('aria-expanded'), 'false')
    assert.ok(document.activeElement === options.trigger)
  })
}

test('picking Auto removes the page\'s theme and the saved one', () => {
  localStorage.setItem('pawlaroid-theme', 'dark')
  const { trigger, auto } = renderPicker('dark')
  open(trigger)
  fireEvent.click(auto)
  assert.equal(root.dataset.theme, undefined)
  assert.equal(localStorage.getItem('pawlaroid-theme'), null)
  assert.equal(auto.getAttribute('aria-pressed'), 'true')
})

for (const [key, from, to] of [
  ['ArrowRight', 'auto', 'light'],
  ['ArrowDown', 'light', 'dark'],
  ['ArrowRight', 'dark', 'auto'],
  ['ArrowLeft', 'dark', 'light'],
  ['ArrowUp', 'light', 'auto'],
  ['ArrowLeft', 'auto', 'dark'],
] as const) {
  test(`${key} moves focus from ${from} to ${to}`, () => {
    const options = renderPicker(from === 'auto' ? undefined : from)
    open(options.trigger)
    assert.ok(document.activeElement === options[from])
    fireEvent.keyDown(options[from], { key })
    assert.ok(document.activeElement === options[to])
  })
}

test('Escape closes the ThemePicker at once, with focus back on the trigger', () => {
  const { trigger, light } = renderPicker()
  open(trigger)
  fireEvent.keyDown(light, { key: 'Escape' })
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
  assert.ok(document.activeElement === trigger)
})

test('a pointerdown outside the ThemePicker closes it', () => {
  const { trigger, outside } = renderPicker()
  open(trigger)
  fireEvent.pointerDown(outside)
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
})

test('a pointerdown on an option does not close the ThemePicker', () => {
  const { trigger, dark } = renderPicker()
  open(trigger)
  fireEvent.pointerDown(dark)
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
})

test('focus moving to an element outside closes the ThemePicker', () => {
  const { trigger, auto, outside } = renderPicker()
  open(trigger)
  fireEvent(auto, new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }))
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
})

test('focus moving to an element inside does not close the ThemePicker', () => {
  const { trigger, auto, light } = renderPicker()
  open(trigger)
  fireEvent(auto, new FocusEvent('focusout', { bubbles: true, relatedTarget: light }))
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
})

test('focus leaving to nowhere does not close the ThemePicker', () => {
  const { trigger, auto } = renderPicker()
  open(trigger)
  fireEvent(auto, new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
  assert.equal(trigger.getAttribute('aria-expanded'), 'true')
})
