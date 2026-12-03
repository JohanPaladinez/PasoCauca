CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  change_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('nurse', 'specialist', 'admin')),
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX profiles_workspace ON profiles(workspace_id);
--> statement-breakpoint
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX sessions_expires ON sessions(expires_at);
--> statement-breakpoint
CREATE TABLE invitations (
  code_hash TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  role TEXT NOT NULL CHECK (role IN ('nurse', 'specialist')),
  created_by TEXT NOT NULL REFERENCES profiles(id),
  used_by TEXT REFERENCES profiles(id),
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX auth_attempts_expires ON auth_attempts(expires_at);
--> statement-breakpoint
CREATE TABLE clinical_records (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  collection TEXT NOT NULL,
  item_id TEXT NOT NULL,
  document TEXT NOT NULL,
  PRIMARY KEY (workspace_id, collection, item_id)
);
--> statement-breakpoint
CREATE TABLE applied_operations (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  operation_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  PRIMARY KEY (workspace_id, profile_id, operation_id)
);
