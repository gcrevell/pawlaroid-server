import type { Route } from '../route.ts'
import { listAssets } from './asset-index.ts'
import { lookupAssets } from './asset-lookup.ts'
import { describeAsset, uploadFile } from './assets.ts'
import { listDevices } from './devices.ts'
import { info } from './info.ts'
import { me } from './me.ts'
import { createPairingCode, pairingCodeStatus } from './pairing-codes.ts'
import { signIn, signOut } from './sessions.ts'
import { listSettings, saveSettings } from './settings.ts'
import { setup } from './setup.ts'

export const v1Routes: Route[] = [
  { method: 'GET', path: '/api/v1/info', auth: 'public', handle: info },
  { method: 'POST', path: '/api/v1/setup', auth: 'public', handle: setup },
  { method: 'POST', path: '/api/v1/sessions', auth: 'public', handle: signIn },
  { method: 'DELETE', path: '/api/v1/sessions/current', handle: signOut },
  { method: 'GET', path: '/api/v1/me', handle: me },
  { method: 'GET', path: '/api/v1/devices', handle: listDevices },
  { method: 'GET', path: '/api/v1/settings', handle: listSettings },
  { method: 'PUT', path: '/api/v1/settings', handle: saveSettings },
  { method: 'GET', path: '/api/v1/assets', auth: 'device', handle: listAssets },
  { method: 'POST', path: '/api/v1/assets', auth: 'device', handle: describeAsset },
  { method: 'POST', path: '/api/v1/assets/lookup', auth: 'device', handle: lookupAssets },
  { method: 'PUT', path: '/api/v1/assets/{id}/files/{sha256}', auth: 'device', handle: uploadFile },
  { method: 'POST', path: '/api/v1/pairing-codes', handle: createPairingCode },
  { method: 'GET', path: '/api/v1/pairing-codes/{id}', handle: pairingCodeStatus },
]
