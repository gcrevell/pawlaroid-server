interface BooleanType {
  type: 'boolean'
  default: boolean
}

interface NumberType {
  type: 'number'
  default: number
  min?: number
  max?: number
  step?: number
  unit?: string
}

interface DropdownType {
  type: 'dropdown'
  default: string
  options: readonly { value: string, name: string, description: string, warning?: string }[]
}

interface PhotoPathType {
  type: 'photoPath'
  default: string
}

export type SettingDefinition = {
  scope: 'server' | 'account'
  name: string
  description?: string
  info?: string
  disabledWhen?: { key: string, is: boolean | string, message: string }
} & (BooleanType | NumberType | DropdownType | PhotoPathType)

const gibibyte = 1024 ** 3

export const settingDefinitions = {
  photoPath: {
    scope: 'server', type: 'photoPath', default: '{USER_ID}/{YYYY}/{MM}/{FILENAME}', name: 'Photo path',
    description: 'Where each photo is saved, including its filename. Type text or add variables, and use / to make a folder.',
  },
  maxFileSizeBytes: {
    scope: 'server', type: 'number', default: 50 * gibibyte, min: gibibyte, step: 10 * gibibyte, unit: 'bytes', name: 'Largest file',
    description: 'The server refuses anything bigger.',
  },
  metadataFormat: {
    scope: 'server', type: 'dropdown', default: 'xmp', name: 'Metadata files', description: "A file next to each photo with its date, location and other details.",
    options: [
      { value: 'off', name: 'Off', description: 'No new files, and the ones already there stay' },
      { value: 'xmp', name: 'XMP', description: "Immich and PhotoPrism read a photo's date and location from it" },
      { value: 'json', name: 'JSON', description: "For reading and scripts; Immich and PhotoPrism don't use it" },
    ],
  },
  metadataScope: {
    scope: 'server', type: 'dropdown', default: 'photo', name: 'Metadata file for', description: 'Whether the files of one photo share a metadata file.',
    options: [
      { value: 'photo', name: 'Each photo', description: 'Like IMG_1234.xmp' },
      { value: 'file', name: 'Every file', description: 'Like IMG_1234.HEIC.xmp, so edits and Live Photo videos have their own' },
    ],
    disabledWhen: { key: 'metadataFormat', is: 'off', message: 'Metadata files are off.' },
  },
  livePhotoVideos: { scope: 'account', type: 'boolean', default: true, name: 'Live Photo videos' },
  rawWithJpeg: {
    scope: 'account', type: 'boolean', default: true, name: 'RAW alongside JPEG',
    description: "The RAW of a RAW and JPEG pair. When off, only the JPEG is backed up. ProRAW isn't affected.",
  },
  allBurstFrames: {
    scope: 'account', type: 'boolean', default: true, name: 'Every burst frame',
    description: 'When off, only the cover frame and the frames you kept.',
  },
  hiddenPhotos: {
    scope: 'account', type: 'boolean', default: true, name: 'Hidden photos',
    info: "iOS doesn't show other apps a Hidden album that needs Face ID to open, so its photos can't be backed up. Turning this on backs up hidden photos only when the album isn't locked.",
  },
  videos: { scope: 'account', type: 'boolean', default: true, name: 'Videos' },
  screenRecordings: {
    scope: 'account', type: 'boolean', default: true, name: 'Screen recordings',
    disabledWhen: { key: 'videos', is: false, message: 'Skipped while Videos is off.' },
  },
  screenshots: { scope: 'account', type: 'boolean', default: true, name: 'Screenshots' },
  edits: {
    scope: 'account', type: 'dropdown', default: 'both', name: 'Edits', description: 'What to back up once a photo is edited.',
    options: [
      { value: 'both', name: 'Original and edit', description: 'Both stay on the server' },
      {
        value: 'edit', name: 'Just the edit', description: 'It replaces the original',
        warning: 'Once an edit is stored, its original is deleted from the server. That includes ProRAW originals.',
      },
      { value: 'original', name: 'Just the original', description: "Edits aren't backed up" },
    ],
  },
  keepOlderEdits: {
    scope: 'account', type: 'boolean', default: true, name: 'Keep older edits',
    description: 'When off, a new edit replaces the last one, and reverting a photo deletes its edit from the server.',
    disabledWhen: { key: 'edits', is: 'original', message: "Edits aren't being backed up." },
  },
  fullSyncDays: {
    scope: 'account', type: 'number', default: 7, min: 1, max: 90, unit: 'days', name: 'Full sync interval',
    description: 'How often each device checks its whole library against the server.',
    info: "Backups normally check only new and changed photos. A full sync compares the whole library with the server and uploads anything that's missing.",
  },
} as const satisfies Record<string, SettingDefinition>

export type SettingKey = keyof typeof settingDefinitions

interface SettingSection {
  id: string
  name: string
  icon: string
  description: string
  adminOnly?: true
  settings: readonly SettingKey[]
}

export const settingSections: readonly SettingSection[] = [
  {
    id: 'files', name: 'Files', icon: 'folder', description: 'How the server stores photos from every account.', adminOnly: true,
    settings: ['photoPath', 'maxFileSizeBytes', 'metadataFormat', 'metadataScope'],
  },
  {
    id: 'uploads', name: 'Uploads', icon: 'upload', description: 'What every device on your account backs up. Turning a type off only stops new uploads.',
    settings: ['livePhotoVideos', 'rawWithJpeg', 'allBurstFrames', 'hiddenPhotos', 'videos', 'screenRecordings', 'screenshots', 'edits', 'keepOlderEdits'],
  },
  {
    id: 'sync', name: 'Sync', icon: 'refresh', description: 'Applies to every device on your account.',
    settings: ['fullSyncDays'],
  },
]
