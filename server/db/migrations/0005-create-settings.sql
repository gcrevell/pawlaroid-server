CREATE TABLE settings (
  user_id INTEGER REFERENCES users (id) ON DELETE CASCADE,  -- null for a server-wide setting
  key TEXT NOT NULL,                                        -- snake_case, like full_sync_days
  value TEXT NOT NULL,                                      -- JSON
  updated_at INTEGER NOT NULL
) STRICT;

CREATE UNIQUE INDEX settings_by_user ON settings (user_id, key) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX settings_server_wide ON settings (key) WHERE user_id IS NULL;
