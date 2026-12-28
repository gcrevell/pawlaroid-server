import { mergeXmp } from './merge-xmp.ts'
import { mergeJson, photoJson } from './metadata-json.ts'
import { photoXmp } from './xmp.ts'

// Each key is the extension too.
export const metadataFormats = {
  xmp: { file: 'an XMP file', write: photoXmp, merge: mergeXmp },
  json: { file: 'a JSON file', write: photoJson, merge: mergeJson },
}

export type MetadataFormat = keyof typeof metadataFormats
