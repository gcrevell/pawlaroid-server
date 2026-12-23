interface BooleanType {
  type: 'boolean'
  default: boolean
}

interface NumberType {
  type: 'number'
  default: number
  min?: number
  max?: number
}

interface DropdownType {
  type: 'dropdown'
  default: string
  options: readonly { value: string }[]
}

interface PhotoPathType {
  type: 'photoPath'
  default: string
}

export type SettingDefinition = { scope: 'server' | 'account' } & (BooleanType | NumberType | DropdownType | PhotoPathType)

const gibibyte = 1024 ** 3

export const settingDefinitions = {
  photoPath: { scope: 'server', type: 'photoPath', default: '{USER_ID}/{YYYY}/{MM}/{FILENAME}' },
  maxFileSizeBytes: { scope: 'server', type: 'number', default: 50 * gibibyte, min: gibibyte },
  edits: { scope: 'account', type: 'dropdown', default: 'both', options: [{ value: 'both' }, { value: 'edit' }, { value: 'original' }] },
} as const satisfies Record<string, SettingDefinition>
