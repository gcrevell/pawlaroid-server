import { HttpError } from './http-error.ts'

interface Field<T> {
  parse: (value: unknown) => T | undefined
  takes: string
}
type Fields = Record<string, Field<unknown>>
type Parsed<F extends Fields> = { [K in keyof F]: F[K] extends Field<infer T> ? T : never }

const field = <T>(parse: Field<T>['parse'], takes: string): Field<T> => ({ parse, takes })
const orNull = <T>({ parse, takes }: Field<T>): Field<T | null> => field((value) => (value === null ? null : parse(value)), `${takes}, or null`)

const text = field((value) => (typeof value === 'string' && value !== '' ? value : undefined), "a string that isn't empty")
const count = field((value) => (Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : undefined), 'a whole number, 0 or more')
const size = field((value) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined), 'a whole number above 0')
const flag = field((value) => (typeof value === 'boolean' ? value : undefined), 'true or false')
const oneOf = <const T extends string>(options: readonly T[]) => field((value) => options.find((option) => option === value), options.join(', ').replace(/, (\w+)$/, ' or $1'))
const range = (limit: number) => field((value) => (typeof value === 'number' && Math.abs(value) <= limit ? value : undefined), `a number from -${limit} to ${limit}`)
const sha256 = field((value) => (typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : undefined), '64 hexadecimal digits')

const isoTime = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?(?:Z|([+-])(\d\d):(\d\d)(?::(\d\d))?)$/
const time = field((value) => {
  const match = typeof value === 'string' ? isoTime.exec(value) : null
  if (!match) return undefined
  const [year, month, day, hour, minute, second, offsetHour, offsetMinute, offsetSecond] = [...match.slice(1, 7), match[9] ?? '0', match[10] ?? '0', match[11] ?? '0'].map(Number)
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  const isReal = date.getUTCMonth() === month - 1 && date.getUTCDate() === day && hour < 24 && minute < 60 && second < 60 && offsetHour < 24 && offsetMinute < 60 && offsetSecond < 60
  if (!isReal) return undefined
  date.setUTCHours(hour, minute, second, Number((match[7] ?? '').slice(0, 3).padEnd(3, '0')))
  const offsetSeconds = (match[8] === '-' ? -1 : 1) * (offsetHour * 3600 + offsetMinute * 60 + offsetSecond)
  return { at: date.getTime() - offsetSeconds * 1000, offsetMinutes: Math.round(offsetSeconds / 60) || 0 }
}, 'an ISO 8601 time with an offset, like 2026-12-06T18:20:00-06:00')

const location = field((value) => parseFields(value, { latitude: range(90), longitude: range(180) }, 'location'), 'an object with latitude and longitude')
const fileTypes = ['photo', 'video', 'pairedVideo', 'alternatePhoto', 'fullSizePhoto', 'fullSizeVideo', 'fullSizePairedVideo', 'adjustmentData'] as const
const fileFields = { type: oneOf(fileTypes), originalFilename: text, uti: text, size, sha256 }
const files = field((value) => {
  if (!Array.isArray(value) || value.length === 0) return undefined
  const parsed = value.map((file: unknown, index) => parseFields(file, fileFields, `files[${index}]`))
  if (new Set(parsed.map((file) => `${file.type} ${file.sha256}`)).size < parsed.length) {
    throw new HttpError(400, 'A file with the same type and sha256 is listed twice in files.')
  }
  return parsed
}, 'a list of one or more files')

const shape = {
  cloudId: orNull(text),
  localId: text,
  originalFilename: text,
  mediaType: oneOf(['image', 'video', 'audio']),
  mediaSubtypes: count,
  burstId: orNull(text),
  burstSelection: count,
  representsBurst: flag,
  takenAt: orNull(time),
  modifiedAt: orNull(time),
  location: orNull(location),
  width: orNull(count),
  height: orNull(count),
  durationMs: orNull(count),
  favorite: flag,
  hidden: flag,
  files,
}

export type AssetFields = ReturnType<typeof assetFields>

export function assetFields(body: Record<string, unknown>) {
  const { takenAt, modifiedAt, ...rest } = parseFields(body, shape, '')
  return { ...rest, takenAt: takenAt?.at ?? null, takenOffsetMinutes: takenAt?.offsetMinutes ?? null, modifiedAt: modifiedAt?.at ?? null }
}

function parseFields<F extends Fields>(source: unknown, fields: F, path: string): Parsed<F> {
  if (typeof source !== 'object' || source === null || Array.isArray(source)) {
    throw new HttpError(400, `Send ${path} as an object with ${Object.keys(fields).join(', ')}.`)
  }
  const parsed: Record<string, unknown> = {}
  for (const [name, { parse, takes }] of Object.entries(fields)) {
    parsed[name] = parse((source as Record<string, unknown>)[name])
    if (parsed[name] === undefined) throw new HttpError(400, `Send ${path ? `${path}.` : ''}${name} as ${takes}.`)
  }
  return parsed as Parsed<F>
}
