import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'
import { saveAsset, type SavedAsset } from './save-asset.ts'

type DeclaredFile = AssetFields['files'][number]

export interface DeclaredAsset extends SavedAsset {
  missing: DeclaredFile[]
}

export function declareAsset(db: DatabaseSync, userId: number, deviceId: number, fields: AssetFields, now: number): DeclaredAsset {
  db.exec('BEGIN')
  try {
    const asset = saveAsset(db, userId, deviceId, fields, now)
    const missing: DeclaredFile[] = []
    for (const file of fields.files) {
      const isStored = declareFile(db, asset.id, file, now)
      if (!isStored) missing.push(file)
    }
    db.exec('COMMIT')
    return { ...asset, missing }
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

function declareFile(db: DatabaseSync, assetId: number, { type, originalFilename, uti, size, sha256 }: DeclaredFile, now: number): boolean {
  const file = { assetId, type, sha256: Buffer.from(sha256, 'hex') }
  db.prepare(`
    UPDATE asset_files SET stored_at = NULL, removed_at = NULL
    WHERE asset_id = :assetId AND type = :type AND sha256 = :sha256 AND removed_at IS NOT NULL
  `).run(file)
  // A stored file keeps its size, which was checked against the bytes on disk.
  const { stored_at: storedAt } = db.prepare(`
    INSERT INTO asset_files (asset_id, type, original_filename, uti, size, sha256, declared_at)
    VALUES (:assetId, :type, :originalFilename, :uti, :size, :sha256, :now)
    ON CONFLICT (asset_id, type, sha256) DO UPDATE SET
      original_filename = excluded.original_filename,
      uti = excluded.uti,
      size = iif(stored_at IS NULL, excluded.size, size),
      declared_at = excluded.declared_at
    RETURNING stored_at
  `).get({ ...file, originalFilename, uti, size, now }) as { stored_at: number | null }
  return storedAt !== null
}
