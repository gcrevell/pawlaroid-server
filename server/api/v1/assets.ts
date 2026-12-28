import { declareAsset } from '../../photos/declare-asset.ts'
import { deleteRemoved } from '../../photos/replace-files.ts'
import { inTurn, storeFile } from '../../photos/store-file.ts'
import { outdatedMetadata, writeMetadata } from '../../photos/write-metadata.ts'
import { settingDefinitions } from '../../settings/setting-definitions.ts'
import { serverSetting } from '../../settings/stored-settings.ts'
import { signedInDevice, type ApiRequest } from '../api-request.ts'
import type { ApiResponse } from '../api-response.ts'
import type { AppContext } from '../app-context.ts'
import { assetFields } from '../asset-fields.ts'
import { HttpError } from '../http-error.ts'

export async function describeAsset(request: ApiRequest, { db, photosDir, now }: AppContext): Promise<ApiResponse> {
  const { user, deviceId } = signedInDevice(request)
  const fields = assetFields(await request.json())
  const limit = serverSetting(db, 'maxFileSizeBytes')
  const tooLarge = fields.files.find(({ size }) => size > limit)
  if (tooLarge) {
    throw new HttpError(413, `${tooLarge.originalFilename} is bigger than this server allows. An admin can raise the limit with the ${settingDefinitions.maxFileSizeBytes.name} setting.`, {}, 'file_too_large')
  }
  const { id, isNew, missing, removed } = declareAsset(db, user.id, deviceId, fields, now())
  if (removed.length > 0 || outdatedMetadata(db, id).length > 0) {
    await inTurn(async () => {
      await deleteRemoved(db, photosDir, removed)
      await writeMetadata(db, photosDir, id)
    })
  }
  return {
    status: isNew ? 201 : 200,
    body: { asset: { id }, missing: missing.map(({ type, sha256 }) => ({ type, sha256 })) },
  }
}

export async function uploadFile(request: ApiRequest, context: AppContext): Promise<ApiResponse> {
  const { user } = signedInDevice(request)
  const { id, sha256 } = request.params
  const { isNew } = await storeFile(request.req, { userId: user.id, assetId: Number(id), sha256: sha256.toLowerCase() }, context)
  return isNew ? { status: 201 } : { status: 200, headers: { Connection: 'close' } }
}
