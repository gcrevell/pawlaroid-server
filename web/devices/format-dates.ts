export interface DateOptions {
  locale?: string
  timeZone?: string
}

const minute = 60 * 1000
const hour = 60 * minute
const day = 24 * hour

function parse(iso: string): Date {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) throw new Error(`Expected an ISO time like "2026-11-02T21:12:00Z", got "${iso}".`)
  return date
}

function dayNumber(date: Date, { locale, timeZone }: DateOptions): number {
  const parts = new Intl.DateTimeFormat(locale, { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date)
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(part('year'), part('month') - 1, part('day')) / day
}

export function addedDate(iso: string, { locale, timeZone }: DateOptions = {}): string {
  return new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'medium' }).format(parse(iso))
}

export function lastSeen(iso: string, now: Date, options: DateOptions = {}): string {
  const seen = parse(iso)
  const elapsed = now.getTime() - seen.getTime()
  if (elapsed < minute) return 'Just now'
  if (elapsed < hour) {
    return new Intl.RelativeTimeFormat(options.locale, { numeric: 'always' }).format(-Math.floor(elapsed / minute), 'minute')
  }
  const daysAgo = dayNumber(now, options) - dayNumber(seen, options)
  const time = () => new Intl.DateTimeFormat(options.locale, { timeZone: options.timeZone, timeStyle: 'short' }).format(seen)
  if (daysAgo === 0) return `Today, ${time()}`
  if (daysAgo === 1) return `Yesterday, ${time()}`
  return addedDate(iso, options)
}
