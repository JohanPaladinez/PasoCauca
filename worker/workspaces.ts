import { ApiError } from '../shared/api-error';
import type { Role, TeamMember, Workspace, WorkspaceDirectory } from '../shared/contracts';
import { adminProfile, fingerprint, limit, type Actor } from './accounts';
import type { Database } from './bindings';

const DAY = 86_400_000;
const workspaceMembership = `
  LEFT JOIN workspace_memberships m ON m.workspace_id = w.id AND m.profile_id = p.id
`;
const primaryStaff = "(p.workspace_id = w.id AND p.role IN ('nurse', 'admin'))";
const clinicAccess = `(${primaryStaff} OR
    (m.revoked_at IS NULL AND (
      m.profile_id IS NOT NULL OR
      (p.workspace_id = w.id AND p.role = 'specialist' AND EXISTS (
        SELECT 1 FROM profiles legacy_staff
        WHERE legacy_staff.workspace_id = w.id AND legacy_staff.role IN ('nurse', 'admin')
      ))
    ))
  )`;

// Specialists created before memberships shared a primary workspace with the
// staff who invited them. Keep that access unless it has been explicitly revoked.
const visibleCenters = `SELECT w.id,
  COALESCE(NULLIF(w.name, ''), (
    SELECT 'Centro de ' || staff.name FROM profiles staff
    WHERE staff.workspace_id = w.id AND staff.role IN ('nurse', 'admin')
    ORDER BY staff.created_at, staff.id LIMIT 1
  ), 'Centro de salud') AS name
  FROM workspaces w
  JOIN profiles p ON p.id = ?
  ${workspaceMembership}
  WHERE ${clinicAccess}`;

export const clinicAccessWitness = `EXISTS (
  SELECT 1 FROM workspaces w JOIN profiles p ON p.id = ?
  ${workspaceMembership}
  WHERE w.id = ? AND ${clinicAccess}
)`;

export function denied() {
  return new ApiError('Tu perfil no tiene acceso a este centro.', 403);
}

async function center(db: Database, profileId: string, id: string): Promise<Workspace> {
  const workspace = await db.prepare(visibleCenters + ' AND w.id = ?').bind(profileId, id).first<Workspace>();
  if (!workspace) throw denied();
  return workspace;
}

export async function authorizeWorkspace(db: Database, actor: Actor, id: string): Promise<Actor> {
  await center(db, actor.profile.id, id);
  return { ...actor, workspaceId: id };
}

export async function directory(db: Database, actor: Actor): Promise<WorkspaceDirectory> {
  const { results } = await db.prepare(visibleCenters + ' ORDER BY w.id <> ?, name COLLATE NOCASE, w.id')
    .bind(actor.profile.id, actor.workspaceId).all<Workspace>();
  return { homeWorkspaceId: actor.workspaceId, workspaces: results };
}

export async function joinCenter(db: Database, request: Request, actor: Actor, rawCode: string): Promise<Workspace> {
  if (actor.profile.role === 'admin') throw new ApiError('Las cuentas de administración gestionan su propio centro.', 403);
  await limit(db, request, 'workspace_join', 40);
  const code = await fingerprint(rawCode.toLowerCase());
  const redemption = crypto.randomUUID();
  const now = Date.now();
  const { id: profileId, role, email } = actor.profile;
  const [claimed] = await db.batch([
    db.prepare(`UPDATE invitations SET used_by = ?, redemption_id = ?
      WHERE code_hash = ? AND used_by IS NULL AND expires_at > ? AND role = ? AND recipient_email = ?`)
      .bind(profileId, redemption, code, now, role, email),
    db.prepare(`INSERT INTO workspace_memberships (workspace_id, profile_id, granted_at)
      SELECT workspace_id, used_by, ? FROM invitations WHERE code_hash = ? AND redemption_id = ?
      ON CONFLICT (workspace_id, profile_id) DO UPDATE SET
        granted_at = excluded.granted_at, revoked_at = NULL`).bind(now, code, redemption),
  ]);
  if (claimed.meta.changes !== 1)
    throw new ApiError('Verifica que el código esté vigente y que corresponda al correo y al tipo de tu perfil.', 400);
  const row = await db.prepare('SELECT workspace_id FROM invitations WHERE code_hash = ? AND redemption_id = ?')
    .bind(code, redemption).first<{ workspace_id: string }>();
  if (!row) throw denied();
  return center(db, profileId, row.workspace_id);
}

function requireStaff(actor: Actor) {
  if (actor.profile.role === 'specialist') throw denied();
}

export async function renameCenter(db: Database, actor: Actor, name: string): Promise<Workspace> {
  requireStaff(actor);
  const result = await db.prepare(`UPDATE workspaces SET name = ? WHERE id = ? AND ${clinicAccessWitness}`)
    .bind(name, actor.workspaceId, actor.profile.id, actor.workspaceId).run();
  if (result.meta.changes !== 1) throw denied();
  return { id: actor.workspaceId, name };
}

type ClinicMember = TeamMember & { primary_staff: number };

export async function members(db: Database, actor: Actor): Promise<TeamMember[]> {
  requireStaff(actor);
  const { results } = await db.prepare(`SELECT p.id, p.name, p.username, p.role,${primaryStaff} AS primary_staff
    FROM profiles p JOIN workspaces w ON w.id = ?
    ${workspaceMembership}
    WHERE ${clinicAccess} AND ${clinicAccessWitness} AND (p.role <> 'admin' OR p.id = ?)
    ORDER BY p.created_at, p.username`)
    .bind(actor.workspaceId, actor.profile.id, actor.workspaceId, adminProfile.id).all<ClinicMember>();
  return results.map(({ primary_staff, ...member }) => ({
    ...member,
    username: member.id === adminProfile.id ? adminProfile.username : member.username,
    revocable: !primary_staff && member.id !== actor.profile.id &&
      (member.role === 'specialist' || actor.profile.role === 'admin'),
  }));
}

export async function invite(db: Database, actor: Actor, role: Role, email: string) {
  requireStaff(actor);
  if (role === 'admin' || (role === 'nurse' && actor.profile.role !== 'admin')) {
    throw new ApiError('Este perfil no puede crear esa invitación.', 403);
  }
  const code = Array.from(crypto.getRandomValues(new Uint8Array(10)), (value) => value.toString(16).padStart(2, '0')).join('');
  const expiresAt = Date.now() + 7 * DAY;
  const [created] = await db.batch([
    db.prepare(`INSERT INTO invitations (code_hash, workspace_id, role, created_by, expires_at, recipient_email)
      SELECT ?, ?, ?, ?, ?, ? WHERE ${clinicAccessWitness}`)
      .bind(await fingerprint(code), actor.workspaceId, role, actor.profile.id, expiresAt, email,
        actor.profile.id, actor.workspaceId),
    db.prepare(`DELETE FROM invitations WHERE code_hash IN (
      SELECT code_hash FROM invitations WHERE expires_at < ? LIMIT 20
    )`).bind(Date.now()),
  ]);
  if (created.meta.changes !== 1) throw denied();
  return { code: code.toUpperCase(), expiresAt };
}

export async function revoke(db: Database, actor: Actor, profileId: string) {
  requireStaff(actor);
  const now = Date.now();
  const { workspaceId, profile } = actor;
  if (profile.id === profileId) throw new ApiError('No puedes quitarte tu propio acceso al centro.', 403);
  const [removed] = await db.batch([
    db.prepare(`INSERT INTO workspace_memberships (workspace_id, profile_id, granted_at, revoked_at)
      SELECT w.id, p.id, ?, ? FROM profiles p JOIN workspaces w ON w.id = ?
      ${workspaceMembership}
      WHERE p.id = ? AND NOT ${primaryStaff} AND ${clinicAccess}
        AND (p.role = 'specialist' OR ? = 'admin') AND ${clinicAccessWitness}
      ON CONFLICT (workspace_id, profile_id) DO UPDATE SET revoked_at = excluded.revoked_at`)
      .bind(now, now, workspaceId, profileId, profile.role, profile.id, workspaceId),
    db.prepare(`DELETE FROM invitations
      WHERE workspace_id = ? AND used_by IS NULL AND recipient_email = (
        SELECT p.email FROM profiles p JOIN workspace_memberships membership ON membership.profile_id = p.id
        WHERE p.id = ? AND membership.workspace_id = ? AND membership.revoked_at = ?
          AND (p.role = 'specialist' OR ? = 'admin')
      ) AND ${clinicAccessWitness}`).bind(workspaceId, profileId, workspaceId, now, profile.role, profile.id, workspaceId),
  ]);
  if (removed.meta.changes !== 1)
    throw new ApiError('No puedes retirar el acceso de este perfil al centro.', 403);
  return { ok: true };
}
