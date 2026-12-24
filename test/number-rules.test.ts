import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { checkSetting } from '../server/settings/check-setting.ts'
import { settingDefinitions } from '../server/settings/setting-definitions.ts'
import type { SettingOfType } from '../web/api/types.ts'
import { checkNumber, rangeOf, typedNumber } from '../web/backup-settings/number-rules.ts'

const gibibyte = 1024 ** 3
const numberSetting = (limits: object) => ({ key: 'number', type: 'number', name: 'Number', value: 7, ...limits }) as unknown as SettingOfType<'number'>
const days = numberSetting({ min: 1, max: 90, unit: 'days' })
const size = numberSetting({ value: 1500000000, min: gibibyte, unit: 'bytes' })

test('the range uses the unit and whichever limits there are', () => {
  const ranges = [days, size, numberSetting({ min: 1, unit: 'days' }), numberSetting({ max: 2.5 * gibibyte, unit: 'bytes' }), numberSetting({})].map(rangeOf)
  assert.deepEqual(ranges, ['1 to 90 days', '1 GiB or more', '1 day or more', '2 GiB or less', undefined])
})

test('each mistake has its message', () => {
  const messages = Object.fromEntries(['', ' ', 'abc', '1e3', '0x10', '7 days', '7.5', '7,5', '-1', '0', '91', '9'.repeat(400)].map((text) => [text, checkNumber(days, text)]))
  const [number, whole, range] = ['Enter a number.', 'Enter a whole number.', 'Enter 1 to 90 days.'].map((problem) => ({ problem }))
  assert.deepEqual(messages, {
    '': number, ' ': number, abc: number, '1e3': number, '0x10': number, '7 days': number,
    '7.5': whole, '7,5': whole,
    '-1': range, '0': range, '91': range, ['9'.repeat(400)]: range,
  })
  assert.deepEqual(checkNumber(size, '0'), { problem: 'Enter 1 GiB or more.' })
  assert.deepEqual(checkNumber(size, '8388608'), { problem: 'Enter a smaller number.' })
})

test('an allowed number is one the server takes, with a size in bytes', () => {
  assert.deepEqual(['1', '90', ' 14 ', '07'].map((text) => checkNumber(days, text)), [{ value: 1 }, { value: 90 }, { value: 14 }, { value: 7 }])
  assert.deepEqual(checkNumber(size, '100'), { value: 107374182400 })
  assert.deepEqual(checkNumber(size, '8388607'), { value: 8388607 * gibibyte })
  assert.equal(checkSetting(settingDefinitions.maxFileSizeBytes, 8388607 * gibibyte), undefined)
})

test('a size starts as its exact number of GiB', () => {
  assert.equal(Number(typedNumber(size)) * gibibyte, 1500000000)
})
