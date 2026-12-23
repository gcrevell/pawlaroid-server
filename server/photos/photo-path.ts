import type { AssetFields } from '../api/asset-fields.ts'
import { isInIncoming } from './photos-dir.ts'

export interface PathAsset {
  id: number
  originalFilename: string
  takenAt: number | null
  takenOffsetMinutes: number | null
  createdAt: number
}

interface PathUser {
  id: number
  username: string
}

export type PathFile = Pick<AssetFields['files'][number], 'type' | 'originalFilename' | 'uti'>

// A name on disk can be 255 bytes. The rest is room for a number, _edited and an extension.
const maxNameLength = 200
const extensionPattern = /\.([A-Za-z0-9]+)$/
const allowedExtensions = ['heic', 'heif', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'tif', 'tiff', 'dng', 'mov', 'mp4', 'm4v', 'aae']
const extensionsByUti = new Map([
  ['public.heic', 'heic'],
  ['public.heif', 'heif'],
  ['public.jpeg', 'jpg'],
  ['public.png', 'png'],
  ['com.compuserve.gif', 'gif'],
  ['org.webmproject.webp', 'webp'],
  ['public.avif', 'avif'],
  ['public.tiff', 'tiff'],
  ['com.adobe.raw-image', 'dng'],
  ['com.apple.quicktime-movie', 'mov'],
  ['public.mpeg-4', 'mp4'],
  ['com.apple.m4v-video', 'm4v'],
])
const editedTypes: PathFile['type'][] = ['fullSizePhoto', 'fullSizeVideo', 'fullSizePairedVideo']

export function fillTemplate(template: string, asset: PathAsset, user: PathUser): string {
  const values = templateValues(asset, user)
  const filled = template.replace(/\{[^{}]*\}/g, (variable) => values[variable].replace(/[^A-Za-z0-9._ -]/g, ''))
  const path = filled.split('/').map(safeName).join('/')
  return isInIncoming(path) ? `_${path}` : path
}

export function filePath(base: string, file: PathFile, number = 1): string {
  // IMG_1234-2.AAE would look like part of another photo, IMG_1234-2.HEIC.
  const isLaterEditFile = file.type === 'adjustmentData' && number > 1
  const variant = isLaterEditFile || editedTypes.includes(file.type) ? '_edited' : ''
  return `${numbered(`${base}${variant}`, number)}.${extensionOf(file)}`
}

export function numbered(path: string, number: number): string {
  return number === 1 ? path : `${path}-${number}`
}

function templateValues(asset: PathAsset, user: PathUser): Record<string, string> {
  const date = new Date((asset.takenAt ?? asset.createdAt) + (asset.takenOffsetMinutes ?? 0) * 60_000)
  return {
    '{USER_ID}': String(user.id),
    '{USER_NAME}': user.username,
    '{YYYY}': String(date.getUTCFullYear()).padStart(4, '0'),
    '{MM}': String(date.getUTCMonth() + 1).padStart(2, '0'),
    '{DD}': String(date.getUTCDate()).padStart(2, '0'),
    '{FILENAME}': asset.originalFilename.replace(extensionPattern, ''),
    '{ASSET_ID}': String(asset.id),
  }
}

// exFAT drops periods at the end of a name, and Windows drops spaces too, so two folders here could be one on disk.
function safeName(name: string): string {
  return name.slice(0, maxNameLength).replace(/[. ]+$/, '') || '_'
}

function extensionOf({ type, originalFilename, uti }: PathFile): string {
  if (type === 'adjustmentData') return 'AAE'
  const extension = extensionPattern.exec(originalFilename)?.[1]
  if (extension && allowedExtensions.includes(extension.toLowerCase())) return extension
  return extensionsByUti.get(uti) ?? 'bin'
}
