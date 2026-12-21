ALTER TABLE admin_members ADD COLUMN password_hash text;
CREATE TABLE admin_password_challenges (
  email text PRIMARY KEY, token_hash text NOT NULL UNIQUE, member_id text REFERENCES admin_members(id) ON DELETE CASCADE,
  purpose text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE INDEX admin_password_challenges_expiry_idx ON admin_password_challenges(expires_at);

