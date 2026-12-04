import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { addedDate, lastSeen } from '../web/devices/format-dates.ts'

const options = { locale: 'en-US', timeZone: 'America/New_York' }
const nineThirtyPm = new Date('2026-11-05T02:30:00Z')
const twelveTenAm = new Date('2026-11-04T05:10:00Z')

function ago(now: Date, seconds: number): string {
  return lastSeen(new Date(now.getTime() - seconds * 1000).toISOString(), now, options)
}

test('the added date is the month, day and year in the time zone', () => {
  assert.equal(addedDate('2026-11-02T21:12:00Z', options), 'Nov 2, 2026')
  assert.equal(addedDate('2026-11-03T04:59:59Z', options), 'Nov 2, 2026')
  assert.equal(addedDate('2026-11-03T05:00:00Z', options), 'Nov 3, 2026')
  assert.equal(addedDate('2026-11-02T21:12:00Z', { locale: 'en-US', timeZone: 'Pacific/Auckland' }), 'Nov 3, 2026')
})

test('under a minute is Just now, and a time after now is too', () => {
  assert.equal(ago(nineThirtyPm, 0), 'Just now')
  assert.equal(ago(nineThirtyPm, 59), 'Just now')
  assert.equal(ago(nineThirtyPm, -5 * 60), 'Just now')
})

test('under an hour counts whole minutes, rounding down', () => {
  assert.equal(ago(nineThirtyPm, 60), '1 minute ago')
  assert.equal(ago(nineThirtyPm, 4 * 60 + 59), '4 minutes ago')
  assert.equal(ago(nineThirtyPm, 59 * 60 + 59), '59 minutes ago')
})

test('an hour or more earlier today is Today and the time', () => {
  assert.equal(ago(nineThirtyPm, 60 * 60), 'Today, 8:30 PM')
  assert.equal(lastSeen('2026-11-05T01:12:00Z', nineThirtyPm, options), 'Today, 8:12 PM')
  assert.equal(lastSeen('2026-11-04T05:00:00Z', nineThirtyPm, options), 'Today, 12:00 AM')
})

test('the day before is Yesterday and the time', () => {
  assert.equal(lastSeen('2026-11-04T04:59:59Z', nineThirtyPm, options), 'Yesterday, 11:59 PM')
  assert.equal(lastSeen('2026-11-03T05:00:00Z', nineThirtyPm, options), 'Yesterday, 12:00 AM')
})

test('two or more days back is the date', () => {
  assert.equal(lastSeen('2026-11-03T04:59:59Z', nineThirtyPm, options), 'Nov 2, 2026')
  assert.equal(lastSeen('2026-10-14T16:00:00Z', nineThirtyPm, options), 'Oct 14, 2026')
})

test('minutes win over midnight: 30 minutes ago reads as minutes across it', () => {
  assert.equal(ago(twelveTenAm, 30 * 60), '30 minutes ago')
  assert.equal(ago(twelveTenAm, 10 * 60), '10 minutes ago')
})

test('just after midnight, an hour back is Yesterday', () => {
  assert.equal(ago(twelveTenAm, 60 * 60), 'Yesterday, 11:10 PM')
  assert.equal(ago(twelveTenAm, 5 * 60 * 60 + 11 * 60), 'Yesterday, 6:59 PM')
})

test('Today and Yesterday follow the calendar on the 25-hour day clocks go back', () => {
  const now = new Date('2026-11-02T04:30:00Z')
  assert.equal(lastSeen('2026-11-01T04:30:00Z', now, options), 'Today, 12:30 AM')
  assert.equal(lastSeen('2026-11-01T03:59:00Z', now, options), 'Yesterday, 11:59 PM')
  assert.equal(lastSeen('2026-10-31T03:59:00Z', now, options), 'Oct 30, 2026')
})

test('a time that is not ISO throws and says what is expected', () => {
  assert.throws(() => addedDate('last Tuesday', options), /Expected an ISO time like "2026-11-02T21:12:00Z", got "last Tuesday"\./)
  assert.throws(() => lastSeen('', nineThirtyPm, options), /Expected an ISO time/)
})
