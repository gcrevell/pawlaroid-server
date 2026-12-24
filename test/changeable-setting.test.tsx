import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { beforeEach, test } from 'node:test'
import { fireEvent, render, screen } from '@testing-library/preact'
import type { SettingResponse } from '../web/api/types.ts'
import { ChangeableSetting, SettingForm } from '../web/backup-settings/changeable-setting.tsx'
import type { SaveStatus } from '../web/backup-settings/use-settings.ts'

const setting = { key: 'interval', type: 'number', name: 'Interval', description: 'How often.', value: 7 } as unknown as SettingResponse

let saves: number
let show: (props?: { status?: SaveStatus; disabledReason?: string }) => void

beforeEach(() => {
  saves = 0
  const page = (props = {}) => (
    <>
      <input aria-label="Elsewhere" />
      <ChangeableSetting setting={setting} shown="7 days" {...props}>
        {(editing) => (
          <SettingForm name="Interval" editing={editing} canSave save={() => { saves += 1 }}>
            <input aria-label="Interval" defaultValue="7" />
            <p class="form-failure">{editing.failure}</p>
          </SettingForm>
        )}
      </ChangeableSetting>
    </>
  )
  const { rerender } = render(page())
  show = (props) => rerender(page(props))
})

const change = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Change Interval' })
const field = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Interval' })
const elsewhere = () => screen.getByRole('textbox', { name: 'Elsewhere' })
const cancel = () => fireEvent.click(screen.getByRole('button', { name: 'Cancel changing Interval' }))
const submit = () => fireEvent.submit(field()!.form!)
const text = (selector: string) => document.querySelector(selector)?.textContent
const isFocused = (element: Element | null) => element !== null && document.activeElement === element
const saving = (): SaveStatus => ({ step: 'saving', value: 14 })
const failed: SaveStatus = { step: 'failed', error: 'The disk is full.' }

test('Change swaps the value for the form and focuses its field', () => {
  assert.deepEqual([field() === null, text('dd > span'), text('.setting-description')], [true, '7 days', undefined])
  fireEvent.click(change())
  assert.ok(isFocused(field()))
  assert.deepEqual([text('dd > span'), text('.setting-description')], [undefined, 'How often.'])
})

for (const [way, close] of Object.entries({ Cancel: cancel, Escape: () => fireEvent.keyDown(field()!, { key: 'Escape' }) })) {
  test(`${way} closes the form with nothing saved and focuses Change`, () => {
    fireEvent.click(change())
    close()
    assert.ok(field() === null)
    assert.ok(isFocused(change()))
    assert.equal(saves, 0)
  })
}

test('the form saves once, stays open while saving, then closes and focuses Change', () => {
  fireEvent.click(change())
  submit()
  show({ status: saving() })
  submit()
  assert.equal(saves, 1)
  assert.ok(isFocused(field()))
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save Interval' })
  assert.deepEqual([save.disabled, save.getAttribute('aria-disabled')], [false, 'true']) // so it keeps focus

  show({ status: { step: 'saved' } })
  assert.ok(field() === null)
  assert.ok(isFocused(change()))
  assert.equal(text('[role="status"]'), 'Saved')
})

test('focus stays where the person moved it while saving', () => {
  fireEvent.click(change())
  show({ status: saving() })
  elsewhere().focus()
  show({ status: { step: 'saved' } })
  assert.ok(field() === null)
  assert.ok(isFocused(elsewhere()))
})

test('a failed save shows in the open form only, and is gone after Cancel', () => {
  fireEvent.click(change())
  show({ status: saving() })
  show({ status: failed })
  assert.deepEqual([text('.form-failure'), text('.setting-error')], ['The disk is full.', ''])

  cancel()
  assert.equal(text('.setting-error'), '')
  fireEvent.click(change())
  assert.equal(text('.form-failure'), '')
})

test('a save that fails after Cancel says so in the row', () => {
  fireEvent.click(change())
  show({ status: saving() })
  cancel()
  show({ status: failed })
  assert.equal(text('.setting-error'), 'The disk is full.')
})

test('a row that is turned off closes its form, which stays closed once the row is back on', () => {
  fireEvent.click(change())
  elsewhere().focus()
  show({ disabledReason: 'Skipped while Videos is off.' })
  assert.deepEqual([field() === null, change().disabled], [true, true])
  assert.ok(isFocused(elsewhere()))

  show()
  assert.deepEqual([field() === null, change().disabled], [true, false])
  assert.ok(isFocused(elsewhere()))
})
