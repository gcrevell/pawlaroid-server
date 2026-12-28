import type { Written } from './merge-xmp.ts'
import type { PhotoMetadata } from './photo-metadata.ts'

// Node has these, but TypeScript's types don't yet.
interface NewerJson {
  parse: (text: string, reviver: (key: string, value: unknown, context: { source?: string }) => unknown) => unknown
  rawJSON: (text: string) => unknown
}

const { parse, rawJSON } = JSON as unknown as NewerJson

export function photoJson(metadata: PhotoMetadata): string {
  return `${JSON.stringify(metadata, null, 2)}\n`
}

// Returns undefined for a file that isn't a JSON object, which has to be left alone.
export function mergeJson(text: string, metadata: PhotoMetadata): { text: string, written: Written } | undefined {
  const others = othersIn(text, metadata)
  return others && { text: photoJson({ ...metadata, ...Object.fromEntries(others) }), written: metadata }
}

// What other apps added to a file, or undefined for one that isn't a JSON object.
export function addedToJson(text: string, metadata: PhotoMetadata): string[] | undefined {
  return othersIn(text, metadata)?.map((entry) => JSON.stringify(entry))
}

function othersIn(text: string, metadata: PhotoMetadata): [string, unknown][] | undefined {
  const found = objectIn(text)
  return found && Object.entries(found).filter(([key]) => !Object.hasOwn(metadata, key))
}

function objectIn(text: string): object | undefined {
  if (!text.trimStart().startsWith('{')) return undefined
  try {
    return parse(text, keepNumber) as object
  } catch {
    return undefined
  }
}

// A number that JavaScript would write differently, like a 20-digit ID, is written back as it was.
function keepNumber(_key: string, value: unknown, { source }: { source?: string }): unknown {
  return typeof value === 'number' && source !== undefined && String(value) !== source ? rawJSON(source) : value
}
