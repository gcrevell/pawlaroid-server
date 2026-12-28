CREATE TABLE metadata_files (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES assets (id),
  file_id INTEGER REFERENCES asset_files (id),        -- null when it's for the whole photo
  path TEXT NOT NULL UNIQUE COLLATE NOCASE,           -- recorded before writing; NOCASE because exFAT and APFS ignore case
  content_sha256 BLOB,                                -- of what Pawlaroid would write on its own, null until it's written, empty while it's written again
  written_taken_at TEXT,                              -- the date and location Pawlaroid last put in it, for merging
  written_latitude REAL,
  written_longitude REAL
) STRICT;

CREATE INDEX metadata_files_by_asset ON metadata_files (asset_id);
