ALTER TABLE users ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1) AND (is_owner = 0 OR is_admin = 1));

UPDATE users SET is_owner = 1 WHERE id = (SELECT MIN(id) FROM users WHERE is_admin = 1);

CREATE UNIQUE INDEX users_one_owner ON users (is_owner) WHERE is_owner = 1;
