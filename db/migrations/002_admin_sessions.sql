CREATE TABLE admin_sessions (
    token_hash text PRIMARY KEY,
    expires_at timestamptz NOT NULL
);

CREATE INDEX admin_sessions_expiry_idx ON admin_sessions (expires_at);
