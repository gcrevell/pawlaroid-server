import type { SettingResponse } from '../../server/api/v1/settings-response.ts'

export type SettingKey = SettingResponse['key']
export type SettingValue = SettingResponse['value']
export type SettingOfType<Type extends SettingResponse['type']> = Extract<SettingResponse, { type: Type }>

export type { DeviceResponse as Device } from '../../server/api/v1/device-response.ts'
export type { InfoResponse as Info } from '../../server/api/v1/info-response.ts'
export type { PairingCodeResponse as PairingCode, PairingCodeStatusResponse as PairingCodeStatus } from '../../server/api/v1/pairing-code-response.ts'
export type { SectionResponse, SettingResponse, SettingsResponse } from '../../server/api/v1/settings-response.ts'
export type { UserResponse as User } from '../../server/api/v1/user-response.ts'
