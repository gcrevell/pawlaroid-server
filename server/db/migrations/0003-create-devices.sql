CREATE TABLE devices (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  install_id TEXT NOT NULL,
  name TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  archived_at INTEGER,
  UNIQUE (user_id, install_id)
) STRICT;

ALTER TABLE sessions ADD COLUMN device_id INTEGER REFERENCES devices (id) ON DELETE CASCADE;
