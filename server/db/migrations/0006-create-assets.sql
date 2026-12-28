CREATE TABLE assets (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id),     -- no ON DELETE: removing a user with photos fails
  device_id INTEGER REFERENCES devices (id),          -- the first uploader, no ON DELETE; null kept for a future web upload
  cloud_id TEXT,                                      -- PHCloudIdentifier, null when iCloud Photos is off
  local_id TEXT NOT NULL,                             -- PHAsset.localIdentifier on the first uploader
  original_filename TEXT NOT NULL,                    -- the original's name, for {FILENAME}, sent even when only the edit uploads
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video', 'audio')),
  media_subtypes INTEGER NOT NULL DEFAULT 0,          -- PHAssetMediaSubtype bitmask, as sent
  burst_id TEXT,                                      -- PHAsset.burstIdentifier, shared by every frame of one burst
  burst_selection INTEGER NOT NULL DEFAULT 0,         -- PHAssetBurstSelectionType bitmask: autoPick, userPick
  represents_burst INTEGER NOT NULL DEFAULT 0 CHECK (represents_burst IN (0, 1)),
  taken_at INTEGER,
  taken_offset_minutes INTEGER,                       -- the UTC offset sent with takenAt, so the path uses the local date
  modified_at INTEGER,
  latitude REAL,
  longitude REAL,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
  path_base TEXT UNIQUE COLLATE NOCASE,               -- the filled-in path template, e.g. 1/2026/12/IMG_1234, set with the first file
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE UNIQUE INDEX assets_by_cloud_id ON assets (user_id, cloud_id) WHERE cloud_id IS NOT NULL;
CREATE UNIQUE INDEX assets_by_local_id ON assets (device_id, local_id) WHERE cloud_id IS NULL;
CREATE INDEX assets_by_burst ON assets (user_id, burst_id) WHERE burst_id IS NOT NULL;

CREATE TABLE asset_files (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES assets (id),   -- no ON DELETE: backups are one-way
  type TEXT NOT NULL,                                 -- PHAssetResourceType: photo, pairedVideo, fullSizePhoto, adjustmentData, …
  original_filename TEXT NOT NULL,
  uti TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 BLOB NOT NULL CHECK (length(sha256) = 32),
  path TEXT UNIQUE COLLATE NOCASE,                    -- reserved before writing; NOCASE because exFAT and APFS ignore case
  declared_at INTEGER NOT NULL,
  stored_at INTEGER,                                  -- null until the file is on disk and verified
  removed_at INTEGER,                                 -- set when an edit or a revert replaced this file
  UNIQUE (asset_id, type, sha256)
) STRICT;
