import { DOMParser, onWarningStopParsing, XMLSerializer, type Attr, type Document, type Element, type Node } from '@xmldom/xmldom'
import type { PhotoMetadata } from './photo-metadata.ts'
import { exifNamespace, pawlaroidNamespace, photoXmp, rdfNamespace } from './xmp.ts'

// The date and location that Pawlaroid itself last put in a file.
export type Written = Pick<PhotoMetadata, 'takenAt' | 'location'>

type Location = NonNullable<PhotoMetadata['location']>

const photoshopNamespace = 'http://ns.adobe.com/photoshop/1.0/'
const dateFields =['DateTimeOriginal']
const locationFields = ['GPSLatitude', 'GPSLongitude']

// Returns undefined for a file that can't be merged into, which has to be left alone.
export function mergeXmp(text: string, metadata: PhotoMetadata, written: Written): { text: string, written: Written } | undefined {
  const doc = parse(text)
  const rdf = doc?.getElementsByTagNameNS(rdfNamespace, 'RDF')[0]
  if (!doc || !rdf) return undefined
  const theirs = descriptionsIn(rdf)
  const ours = descriptionsIn(parse(photoXmp(metadata))!.documentElement!.getElementsByTagNameNS(rdfNamespace, 'RDF')[0])[0]

  // Immich writes a date to both, and it and PhotoPrism read DateCreated first.
  const dates = [...fieldsIn(theirs, exifNamespace, dateFields), ...fieldsIn(theirs, photoshopNamespace, ['DateCreated'])]
  const coordinates = fieldsIn(theirs, exifNamespace, locationFields)
  const isDateOurs = isOurs(dates, written.takenAt, metadata.takenAt, isDate)
  const isLocationOurs = isOurs(coordinates, written.location, metadata.location, isLocation)
  for (const field of fieldsIn(theirs, pawlaroidNamespace)) remove(field)
  for (const field of isDateOurs ? dates : fieldsIn([ours], exifNamespace, dateFields)) remove(field)
  for (const field of isLocationOurs ? coordinates : fieldsIn([ours], exifNamespace, locationFields)) remove(field)

  ours.setAttributeNS(rdfNamespace, 'rdf:about', theirs[0]?.getAttributeNS(rdfNamespace, 'about') ?? '')
  const end = isBlank(rdf.lastChild) ? rdf.lastChild : null
  rdf.insertBefore(doc.createTextNode('\n    '), end)
  rdf.insertBefore(doc.importNode(ours, true), end)
  return {
    // A \r here was written as &#13;, and would be read as \n the next time.
    text: new XMLSerializer().serializeToString(doc).replaceAll('\r', '&#13;'),
    written: {
      takenAt: isDateOurs ? metadata.takenAt : written.takenAt,
      location: isLocationOurs ? metadata.location : written.location,
    },
  }
}

function parse(text: string): Document | undefined {
  // The text was read as UTF-8, and is written as UTF-8 too.
  if (/^\uFEFF?<\?xml[^>]*encoding=["'](?!utf-8["'])/i.test(text)) return undefined
  try {
    // By default the parser also turns other line separators, such as U+2028, into \n.
    const normalizeLineEndings = (source: string) => source.replace(/\r\n?/g, '\n')
    const doc = new DOMParser({ onError: onWarningStopParsing, normalizeLineEndings }).parseFromString(text.replace(/^\uFEFF/, ''), 'text/xml')
    return doc.doctype ? undefined : doc
  } catch {
    return undefined
  }
}

function descriptionsIn(rdf: Element): Element[] {
  return Array.from(rdf.childNodes).filter((node): node is Element => node.namespaceURI === rdfNamespace && node.localName === 'Description')
}

// A field can be an element or an attribute.
function fieldsIn(descriptions: Element[], namespace: string, names?: string[]): Node[] {
  return descriptions
    .flatMap((description): Node[] => [...Array.from(description.attributes), ...Array.from(description.childNodes)])
    .filter(({ namespaceURI, localName }) => namespaceURI === namespace && (!names || names.includes(localName!)))
}

// If another app set the date Pawlaroid is about to write, it doesn't matter who did. That's also how a write looks when it stopped before it was recorded.
function isOurs<T>(fields: Node[], written: T | undefined, current: T | undefined, matches: (fields: Node[], value: T) => boolean): boolean {
  if (fields.length === 0) return written === undefined || current === undefined
  return [written, current].some((value) => value !== undefined && matches(fields, value))
}

const datePattern = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(:\d\d)?(?:\.\d+)?(Z|[+-]\d\d:\d\d)?$/

function isDate(fields: Node[], takenAt: string): boolean {
  const [, ourMinute, ourSecond, ourOffset] = datePattern.exec(takenAt)!
  return fields.every(({ textContent }) => {
    const [found, minute, second = ':00', offset = ourOffset] = datePattern.exec(textContent!.trim()) ?? []
    if (found === undefined) return false
    if (offset === ourOffset) return minute + second === ourMinute + ourSecond
    return offset === 'Z' && Date.parse(`${minute}${second}Z`) === Date.parse(ourMinute + ourSecond + ourOffset)
  })
}

const coordinatePattern = /^(\d+),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?([NSEW])$/

function isLocation(fields: Node[], { latitude, longitude }: Location): boolean {
  const areNear = (name: string, ours: number) => {
    const found = fields.filter(({ localName }) => localName === name).map(({ textContent }) => degreesIn(textContent!.trim()))
    // About a meter, because other apps round.
    return found.length > 0 && found.every((degrees) => Math.abs(degrees - ours) < 0.00001)
  }
  return areNear('GPSLatitude', latitude) && areNear('GPSLongitude', longitude)
}

function degreesIn(coordinate: string): number {
  const [, degrees, minutes, seconds = '0', direction] = coordinatePattern.exec(coordinate) ?? []
  const size = Number(degrees) + Number(minutes) / 60 + Number(seconds) / 3600
  return direction === 'S' || direction === 'W' ? -size : size
}

// Takes the space before an element with it, and its rdf:Description once nothing else is in there.
function remove(field: Node): void {
  const isAttribute = field.nodeType === field.ATTRIBUTE_NODE
  const parent = isAttribute ? (field as Attr).ownerElement! : field.parentNode as Element
  if (isAttribute) {
    parent.removeAttributeNode(field as Attr)
  } else {
    if (isBlank(field.previousSibling)) parent.removeChild(field.previousSibling!)
    parent.removeChild(field)
  }
  const isEmpty = Array.from(parent.childNodes).every(isBlank)
    && Array.from(parent.attributes).every(({ prefix, name, localName }) => prefix === 'xmlns' || name === 'xmlns' || localName === 'about')
  if (isEmpty && parent.namespaceURI === rdfNamespace && parent.localName === 'Description') remove(parent)
}

function isBlank(node: Node | null): boolean {
  return node !== null && node.nodeType === node.TEXT_NODE && node.textContent!.trim() === ''
}
