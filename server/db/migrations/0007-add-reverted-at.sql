-- Set on an edited file when its photo is reverted, and null again once a newer description lists it.
ALTER TABLE asset_files ADD COLUMN reverted_at INTEGER;
