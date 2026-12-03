ALTER TABLE workspaces ADD COLUMN name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE invitations ADD COLUMN recipient_email TEXT;
--> statement-breakpoint
ALTER TABLE invitations ADD COLUMN redemption_id TEXT;
--> statement-breakpoint
CREATE INDEX invitations_recipient ON invitations(workspace_id, recipient_email);
--> statement-breakpoint
CREATE TABLE workspace_memberships (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  granted_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (workspace_id, profile_id)
);
--> statement-breakpoint
CREATE INDEX workspace_memberships_profile ON workspace_memberships(profile_id, workspace_id);
