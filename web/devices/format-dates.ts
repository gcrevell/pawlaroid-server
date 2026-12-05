export interface DateOptions {
  locale?: string
  timeZone?: string
}

const minute = 60 * 1000
const hour = 60 * minute
const day = 24 * hour
const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

function parse(iso: string): Date {
  const date = new Date(iso)
  if (!isoTime.test(iso) || Number.isNaN(date.getTime())) {
    throw new Error(`Expected an ISO time with a time zone, like "2026-11-02T21:12:00Z", got ${JSON.stringify(iso)}.`)
  }
  return date
}

function dayNumber(date: Date, gregorian: Intl.DateTimeFormat): number {
  const parts = gregorian.formatToParts(date)
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(part('year'), part('month') - 1, part('day')) / day
}

export function addedDate(iso: string, { locale, timeZone }: DateOptions = {}): string {
  return new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'medium' }).format(parse(iso))
}

export function lastSeen(iso: string, now: Date, options: DateOptions = {}): string {
  const seen = parse(iso)
  if (Number.isNaN(now.getTime())) throw new Error(`lastSeen needs now to be a valid Date, got ${String(now)}.`)
  const { locale, timeZone } = options
  const minutes = new Intl.RelativeTimeFormat(locale, { numeric: 'always' })
  const time = new Intl.DateTimeFormat(locale, { timeZone, timeStyle: 'short' })
  const gregorian = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
  const elapsed = now.getTime() - seen.getTime()
  if (elapsed < minute) return 'Just now'
  if (elapsed < hour) return minutes.format(-Math.floor(elapsed / minute), 'minute')
  const daysAgo = dayNumber(now, gregorian) - dayNumber(seen, gregorian)
  if (daysAgo === 0) return `Today, ${time.format(seen)}`
  if (daysAgo === 1) return `Yesterday, ${time.format(seen)}`
  return addedDate(iso, options)
}
