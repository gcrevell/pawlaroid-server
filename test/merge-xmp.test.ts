import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { mergeXmp, type Written } from '../server/photos/merge-xmp.ts'
import type { PhotoMetadata } from '../server/photos/photo-metadata.ts'
import { photoXmp } from '../server/photos/xmp.ts'

const chicago = { latitude: 41.8781, longitude: -87.6298 }
const oslo = { latitude: 59.9139, longitude: 10.7522 }
const date = '2026-12-06T18:20:00-06:00'
const newDate = '2026-12-08T09:00:00-06:00'

const photo: PhotoMetadata = {
  originalFilename: 'IMG_1234.HEIC', takenAt: date, location: chicago, mediaType: 'image', mediaSubtypes: 0,
  favorite: false, hidden: false, localId: 'local-1', files: [],
}

const namespaces = `xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"
  xmlns:digiKam="http://www.digikam.org/ns/1.0/"`
const wrap = (descriptions: string) =>
  `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${descriptions}</rdf:RDF></x:xmpmeta>`
const fileWith = (elements: string, attributes = '') => wrap(`<rdf:Description rdf:about="" ${namespaces} ${attributes}>${elements}</rdf:Description>`)

function merge(text: string, metadata: PhotoMetadata = photo, written: Written = {}) {
  const merged = mergeXmp(text, metadata, written)
  assert.ok(merged)
  return merged
}

const valuesOf = (xmp: string, name: string) => [...xmp.matchAll(new RegExp(`<${name}>([^<]*)</`, 'g'))].map(([, value]) => value)
const datesIn = (xmp: string) => valuesOf(xmp, 'exif:DateTimeOriginal')
const locationsIn = (xmp: string) => [...valuesOf(xmp, 'exif:GPSLatitude'), ...valuesOf(xmp, 'exif:GPSLongitude')]

test('what other apps added stays, as elements and as attributes', () => {
  const description = '<dc:description><rdf:Alt><rdf:li xml:lang="x-default">Tea &amp; cake &lt;3</rdf:li></rdf:Alt></dc:description>'
  const tags = '<digiKam:TagsList><rdf:Seq><rdf:li>Trips/Oslo</rdf:li></rdf:Seq></digiKam:TagsList><!-- a note -->'
  const { text } = merge(fileWith(description + tags, 'xmp:Rating="4"'))
  for (const kept of [description, tags, 'xmp:Rating="4"', '<pawlaroid:favorite>false<']) assert.ok(text.includes(kept), kept)
})

test('unusual characters stay however often the file is merged', () => {
  const odd = 'one\u2028two\u2029three\u0085four&#13;five'
  const file = fileWith(`<dc:description>${odd}</dc:description>`, `xmp:Label="${odd}"`)
  const twice = merge(merge(file.replace('><', '>\r\n<')).text).text
  assert.ok(twice.includes(`<dc:description>${odd}<`) && twice.includes(`xmp:Label="${odd}"`))
})

test('a file that Immich changed keeps all of its changes', () => {
  const immich = readFileSync(join(import.meta.dirname, 'fixtures/immich.xmp'), 'utf8')
  const written = { takenAt: '2026-12-06T18:40:00-06:00', location: chicago }
  const { text, written: recorded } = merge(immich, { ...photo, takenAt: newDate, location: oslo }, written)
  const theirs = (xmp: string) => xmp.replaceAll("'", '"').replace(/\n\s*<rdf:Description[^>]*>\s*<pawlaroid:[^]*?<\/rdf:Description>/g, '').replace(/\s+/g, ' ').trim()
  assert.equal(theirs(text), theirs(immich).replaceAll(' >', '>'))
  assert.match(theirs(text), /2026-11-05T09:15:30.000-05:00.*44,30.738N.*Immich description.*<xmp:Rating>4/)
  assert.deepEqual([valuesOf(text, 'pawlaroid:takenAt'), recorded], [[newDate], written])
})

test('merging again replaces the pawlaroid: fields, however the file writes them', () => {
  const again = merge(merge(fileWith('<xmp:Rating>4</xmp:Rating>')).text, { ...photo, favorite: true }, photo).text
  assert.deepEqual(valuesOf(again, 'pawlaroid:favorite'), ['true'])
  assert.equal(merge(again, { ...photo, favorite: true }, photo).text, again)

  const attributes = wrap(`<rdf:Description rdf:about="" xmlns:p="https://github.com/gcrevell/pawlaroid-server/ns/1.0/" p:favorite="false" p:burstId="old"/>`)
  const { text } = merge(attributes)
  assert.doesNotMatch(text, / p:/)
  assert.equal(text.match(/<rdf:Description/g)?.length, 1)
})

test('a file only Pawlaroid has written comes out as it would write it now', () => {
  const changed = { ...photo, takenAt: newDate, location: undefined, favorite: true }
  const withoutSpaces = (xmp: string) => xmp.replace(/\s+/g, ' ').trim()
  const { text, written } = merge(photoXmp(photo), changed, photo)
  assert.equal(withoutSpaces(text), withoutSpaces(photoXmp(changed)))
  assert.deepEqual(written, { takenAt: newDate, location: undefined })
})

test('a date is updated unless another app changed, added or removed it', () => {
  const cases: [string, string | undefined, string[], string | undefined][] = [
    [`<exif:DateTimeOriginal>${date}</exif:DateTimeOriginal>`, date, [newDate], newDate],
    ['<exif:DateTimeOriginal>2001-01-01T00:00:00Z</exif:DateTimeOriginal>', date, ['2001-01-01T00:00:00Z'], date],
    ['<exif:DateTimeOriginal>2001-01-01T00:00:00Z</exif:DateTimeOriginal>', undefined, ['2001-01-01T00:00:00Z'], undefined],
    ['<exif:DateTimeOriginal>soon</exif:DateTimeOriginal>', date, ['soon'], date],
    [`<exif:DateTimeOriginal>${date}</exif:DateTimeOriginal><exif:DateTimeOriginal>soon</exif:DateTimeOriginal>`, date, [date, 'soon'], date],
    ['', date, [], date],
    ['', undefined, [newDate], newDate],
    // Pawlaroid wrote this and stopped before it could record it.
    [`<exif:DateTimeOriginal>${newDate}</exif:DateTimeOriginal>`, date, [newDate], newDate],
  ]
  for (const [elements, takenAt, dates, recorded] of cases) {
    const { text, written } = merge(fileWith(elements), { ...photo, takenAt: newDate }, { takenAt })
    assert.deepEqual([datesIn(text), written.takenAt], [dates, recorded], elements)
    assert.deepEqual(valuesOf(text, 'pawlaroid:takenAt'), [newDate])
  }
})

test("photoshop:DateCreated counts as the date too, so an old one doesn't hide a new date", () => {
  const both = (created: string) => fileWith(
    `<exif:DateTimeOriginal>${date}</exif:DateTimeOriginal><photoshop:DateCreated>${created}</photoshop:DateCreated>`,
    'xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"',
  )
  const { text } = merge(both('2026-12-06T18:20:00.000-06:00'), { ...photo, takenAt: newDate }, photo)
  assert.deepEqual([datesIn(text), valuesOf(text, 'photoshop:DateCreated')], [[newDate], []])
  const changed = merge(both('2001-01-01T00:00:00Z'), { ...photo, takenAt: newDate }, photo)
  assert.deepEqual([datesIn(changed.text), valuesOf(changed.text, 'photoshop:DateCreated')], [[date], ['2001-01-01T00:00:00Z']])
  assert.equal(changed.written.takenAt, date)
})

test('a location is updated as a pair, unless another app changed, added or removed it', () => {
  const latitude = '<exif:GPSLatitude>41,52.686N</exif:GPSLatitude>'
  const longitude = '<exif:GPSLongitude>87,37.788W</exif:GPSLongitude>'
  const moved = '<exif:GPSLongitude>87,38W</exif:GPSLongitude>'
  const cases: [string, Written['location'], string[], Written['location']][] = [
    [latitude + longitude, chicago, ['59,54.834N', '10,45.132E'], oslo],
    [latitude + moved, chicago, ['41,52.686N', '87,38W'], chicago],
    [`<exif:GPSLatitude>41,52.688N</exif:GPSLatitude>${longitude}`, chicago, ['41,52.688N', '87,37.788W'], chicago],
    [latitude + longitude + moved, chicago, ['41,52.686N', '87,37.788W', '87,38W'], chicago],
    [latitude + longitude, undefined, ['41,52.686N', '87,37.788W'], undefined],
    [latitude, chicago, ['41,52.686N'], chicago],
    ['', chicago, [], chicago],
    ['', undefined, ['59,54.834N', '10,45.132E'], oslo],
  ]
  for (const [elements, location, locations, recorded] of cases) {
    const { text, written } = merge(fileWith(elements), { ...photo, location: oslo }, { location })
    assert.deepEqual([locationsIn(text), written.location], [locations, recorded], elements)
  }
})

test('the same date or location written differently counts as unchanged', () => {
  for (const same of ['2026-12-06T18:20:00.00-06:00', '2026-12-06T18:20-06:00', '2026-12-06T18:20:00', '2026-12-07T00:20:00Z', ` ${date}\n`]) {
    assert.deepEqual(datesIn(merge(fileWith(`<exif:DateTimeOriginal>${same}</exif:DateTimeOriginal>`), { ...photo, takenAt: newDate }, photo).text), [newDate], same)
  }
  const inParis = '2026-12-07T01:20:00+01:00'
  assert.deepEqual(datesIn(merge(fileWith(`<exif:DateTimeOriginal>${inParis}</exif:DateTimeOriginal>`), { ...photo, takenAt: newDate }, photo).text), [inParis])

  const sydney = { latitude: -33.8568, longitude: 151.2153 }
  for (const [same, location] of [
    ['exif:GPSLatitude="41,52,41.16N" exif:GPSLongitude="87,37.7884W"', chicago],
    ['exif:GPSLatitude="33,51.40800001S" exif:GPSLongitude="151,12.918E"', sydney],
  ] as const) {
    const { text } = merge(fileWith('', same), { ...photo, location: oslo }, { location })
    assert.deepEqual(locationsIn(text), ['59,54.834N', '10,45.132E'], same)
    assert.doesNotMatch(text, /exif:GPSLatitude=/)
  }
})

test('fields are found by namespace, in any rdf:Description, whatever the prefixes are', () => {
  const file = `<r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <r:Description r:about="photo" xmlns:exif="http://example.com/other/" exif:DateTimeOriginal="kept"/>
    <r:Description r:about="photo" xmlns:e="http://ns.adobe.com/exif/1.0/"><e:DateTimeOriginal>${date}</e:DateTimeOriginal><e:Flash>1</e:Flash></r:Description>
  </r:RDF>`
  const { text } = merge(file, { ...photo, takenAt: newDate }, photo)
  assert.match(text, /exif:DateTimeOriginal="kept"/)
  assert.match(text, /<e:Flash>1</)
  assert.doesNotMatch(text, /e:DateTimeOriginal/)
  assert.deepEqual(datesIn(text), [newDate])
  assert.equal(text.match(/about="photo"/g)?.length, 3)
  assert.deepEqual(datesIn(merge(text, photo, { takenAt: newDate }).text), [date])
})

test('a file that starts with a byte order mark or a processing instruction merges', () => {
  const { text } = merge(`\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<?xpacket begin="\uFEFF" id="1"?>\n${fileWith('')}\n<?xpacket end="w"?>`)
  assert.match(text, /^<\?xml .*\n<\?xpacket begin="\uFEFF" id="1"\?>[^]*<\?xpacket end="w"\?>$/)
})

test("a file that can't be merged gives nothing", () => {
  const files = [
    '', 'not XML', '{"a": 1}', wrap('<rdf:Description>'), '<x:xmpmeta xmlns:x="adobe:ns:meta/"/>', '<exif:a/>', fileWith('<dc:a b=c/>'), fileWith('<dc:a>&nbsp;</dc:a>'),
    `<!DOCTYPE x [<!ENTITY a "b">]>${fileWith('')}`, `<?xml version="1.0" encoding="ISO-8859-1"?>${fileWith('')}`,
  ]
  for (const file of files) assert.equal(mergeXmp(file, photo, {}), undefined, file)
})
