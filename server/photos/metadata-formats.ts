import { addedToXmp, mergeXmp } from './merge-xmp.ts'
import { addedToJson, mergeJson, photoJson } from './metadata-json.ts'
import { photoXmp } from './xmp.ts'

// Each key is the extension too.
export const metadataFormats = {
  xmp: { file: 'an XMP file', write: photoXmp, merge: mergeXmp, added: addedToXmp },
  json: { file: 'a JSON file', write: photoJson, merge: mergeJson, added: addedToJson },
}

export type MetadataFormat = keyof typeof metadataFormats
