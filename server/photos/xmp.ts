import type { PhotoMetadata } from './photo-metadata.ts'

export const rdfNamespace = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'
export const exifNamespace = 'http://ns.adobe.com/exif/1.0/'
// Files that are already written use this name, so it can't change.
export const pawlaroidNamespace = 'https://github.com/gcrevell/pawlaroid-server/ns/1.0/'

type Value = string | number | boolean | undefined

export function photoXmp({ location, files, ...details }: PhotoMetadata): string {
  const { originalFilename, takenAt, ...rest } = details
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="${rdfNamespace}">
    <rdf:Description rdf:about=""
        xmlns:exif="${exifNamespace}"
        xmlns:pawlaroid="${pawlaroidNamespace}">
${elements('exif', 6, {
  DateTimeOriginal: takenAt,
  GPSLatitude: location && coordinate(location.latitude, 'N', 'S'),
  GPSLongitude: location && coordinate(location.longitude, 'E', 'W'),
})}${elements('pawlaroid', 6, { originalFilename, takenAt, latitude: location?.latitude, longitude: location?.longitude, ...rest })}      <pawlaroid:files>
        <rdf:Seq>
${files.map((file) => `          <rdf:li rdf:parseType="Resource">\n${elements('pawlaroid', 12, { ...file })}          </rdf:li>\n`).join('')}        </rdf:Seq>
      </pawlaroid:files>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
`
}

function elements(prefix: string, indent: number, values: Record<string, Value>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${' '.repeat(indent)}<${prefix}:${name}>${escaped(String(value))}</${prefix}:${name}>\n`)
    .join('')
}

// XMP writes 41.8781 as 41,52.686N: whole degrees, then minutes.
function coordinate(degrees: number, positive: string, negative: string): string {
  const millionths = Math.round(Math.abs(degrees) * 60_000_000)
  return `${Math.floor(millionths / 60_000_000)},${(millionths % 60_000_000) / 1_000_000}${degrees < 0 ? negative : positive}`
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\r': '&#13;' }

function escaped(text: string): string {
  return text
    .replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>\r]/g, (character) => entities[character])
}
