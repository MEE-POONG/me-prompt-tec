CREATE TABLE admin_roles (
  id text PRIMARY KEY, department text NOT NULL, position text NOT NULL, grants jsonb NOT NULL,
  UNIQUE (department, position)
);
CREATE TABLE admin_members (
  id text PRIMARY KEY, email text NOT NULL UNIQUE, subject text UNIQUE, name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending', role_id text REFERENCES admin_roles(id) ON DELETE RESTRICT,
  root boolean NOT NULL DEFAULT false
);
ALTER TABLE admin_sessions ADD COLUMN member_id text REFERENCES admin_members(id) ON DELETE CASCADE;
CREATE INDEX admin_sessions_member_idx ON admin_sessions(member_id);

