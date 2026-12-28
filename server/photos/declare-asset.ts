import type { DatabaseSync } from 'node:sqlite'
import type { AssetFields } from '../api/asset-fields.ts'
import { originalOf, outdated, revertEdits } from './replace-files.ts'
import { saveAsset, type SavedAsset } from './save-asset.ts'

type DeclaredFile = AssetFields['files'][number]

export interface DeclaredAsset extends SavedAsset {
  missing: DeclaredFile[]
  // The paths of the edits that this description reverted, for deleteRemoved.
  removed: string[]
}

export function declareAsset(db: DatabaseSync, userId: number, deviceId: number, fields: AssetFields, now: number): DeclaredAsset {
  db.exec('BEGIN')
  try {
    const asset = saveAsset(db, userId, deviceId, fields, now)
    const declaredAt = asset.isOlder ? outdated : nextDeclaredAt(db, asset.id, now)
    const missing: DeclaredFile[] = []
    for (const file of fields.files) {
      const isStored = declareFile(db, asset.id, file, declaredAt)
      if (!isStored) missing.push(file)
    }
    const isRevert = asset.isNewer && !fields.files.some(({ type }) => originalOf.has(type))
    const removed = isRevert ? revertEdits(db, { userId, assetId: asset.id }, now) : []
    db.exec('COMMIT')
    return { ...asset, missing, removed }
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}

// Each description ranks above the ones before it, even when the clock was set back in between.
function nextDeclaredAt(db: DatabaseSync, assetId: number, now: number): number {
  const { next } = db.prepare('SELECT max(declared_at) + 1 AS next FROM asset_files WHERE asset_id = ?').get(assetId) as { next: number | null }
  return Math.max(now, next ?? 0)
}

function declareFile(db: DatabaseSync, assetId: number, { type, originalFilename, uti, size, sha256 }: DeclaredFile, declaredAt: number): boolean {
  const file = { assetId, type, sha256: Buffer.from(sha256, 'hex') }
  db.prepare(`
    UPDATE asset_files SET stored_at = NULL, removed_at = NULL
    WHERE asset_id = :assetId AND type = :type AND sha256 = :sha256 AND removed_at IS NOT NULL
  `).run(file)
  // A stored file keeps its size, which was checked against the bytes on disk.
  const { stored_at: storedAt } = db.prepare(`
    INSERT INTO asset_files (asset_id, type, original_filename, uti, size, sha256, declared_at)
    VALUES (:assetId, :type, :originalFilename, :uti, :size, :sha256, :declaredAt)
    ON CONFLICT (asset_id, type, sha256) DO UPDATE SET
      original_filename = excluded.original_filename,
      uti = excluded.uti,
      size = iif(stored_at IS NULL, excluded.size, size),
      declared_at = max(declared_at, excluded.declared_at),
      reverted_at = iif(excluded.declared_at > declared_at, NULL, reverted_at)
    RETURNING stored_at
  `).get({ ...file, originalFilename, uti, size, declaredAt }) as { stored_at: number | null }
  return storedAt !== null
}
