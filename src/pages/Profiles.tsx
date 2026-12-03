import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Building2, Check, Clipboard, KeyRound } from 'lucide-react';
import { roleLabels, type Role, type TeamMember, type Workspace } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { createInvitation, listProfiles, renameWorkspace, revokeWorkspaceMember } from '../lib/api';
import { ErrorBox, PageHeader } from '../components/ui';
import { date } from '../lib/hooks';

type InvitedRole = Extract<Role, 'nurse' | 'specialist'>;

export function Profiles() {
  const { user, workspace } = useAuth();
  const { online } = useOutletContext<{ online: boolean }>();
  if (!user) return null;
  const specialist = user.role === 'specialist';

  return (
    <>
      <PageHeader eyebrow="CUENTA" title={specialist ? 'Mi perfil' : 'Perfiles'} />
      <section className="panel padded profile-panel">
        <h2>Mi cuenta</h2>
        <dl>
          <div><dt>Nombre completo</dt><dd>{user.name}</dd></div>
          <div><dt>Nombre de usuario</dt><dd>{user.username}</dd></div>
          {user.email && <div><dt>Correo electrónico</dt><dd>{user.email}</dd></div>}
          <div><dt>Tipo de perfil</dt><dd>{roleLabels[user.role]}</dd></div>
        </dl>
      </section>
      {specialist && <CenterAccess online={online} />}
      {workspace && !specialist && (
        <CenterTeam key={workspace.id} workspace={workspace} canInviteNurse={user.role === 'admin'} online={online} />
      )}
      {user.role === 'nurse' && <CenterAccess online={online} />}
    </>
  );
}

function CenterAccess({ online }: { online: boolean }) {
  const { user, workspace, workspaces, selectWorkspace, joinWorkspace } = useAuth();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const specialist = user?.role === 'specialist';

  async function change(action: () => Promise<void>, confirmation: string) {
    setPending(true);
    setError('');
    setMessage('');
    try {
      await action();
      setMessage(confirmation);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  }

  async function addCenter(event: FormEvent) {
    event.preventDefault();
    if (!code.trim()) return;
    if (await change(() => joinWorkspace(code.trim()), 'Centro agregado. Ya puedes consultar sus registros.')) {
      setCode('');
    }
  }

  return (
    <section className="panel padded profile-panel">
      <div className="section-heading">
        <div>
          <h2>Acceso a centros de salud</h2>
          <p>Elige un centro para consultar únicamente sus pacientes y valoraciones.</p>
        </div>
      </div>
      {workspaces.length === 0 ? (
        <p className="profile-center-empty">Todavía no tienes centros autorizados. Pídele un código al equipo del centro.</p>
      ) : (
        <ul className="profile-centers">
          {workspaces.map((center) => (
            <li key={center.id}>
              <Building2 size={19} aria-hidden="true" />
              <strong>{center.name}</strong>
              {workspace?.id === center.id ? (
                <span className="profile-center-active"><Check size={15} aria-hidden="true" /> Centro activo</span>
              ) : (
                <button className="button small" type="button" disabled={pending || (specialist && !online)} aria-label={`Abrir centro ${center.name}`}
                  onClick={() => void change(() => selectWorkspace(center.id), 'Centro seleccionado.')}>
                  Abrir centro
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="profile-invite profile-add-center" onSubmit={(event) => void addCenter(event)}>
        <label>
          Código de acceso
          <input value={code} onChange={(event) => setCode(event.target.value)}
            autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={64}
            aria-describedby="center-access-help" required />
        </label>
        <button className="button primary" disabled={!online || pending || !code.trim()}>
          <KeyRound size={16} aria-hidden="true" />
          Agregar centro
        </button>
      </form>
      <p id="center-access-help" className="profile-help">
        Cada código agrega un centro a tu cuenta. {specialist
          ? 'Necesitas conexión para agregar centros y consultar los registros clínicos.'
          : 'Necesitas conexión para agregar un centro.'}
      </p>
      {message && <p className="profile-success" role="status">{message}</p>}
      <ErrorBox message={error} />
    </section>
  );
}

function CenterTeam({
  workspace,
  canInviteNurse,
  online,
}: {
  workspace: Workspace;
  canInviteNurse: boolean;
  online: boolean;
}) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [role, setRole] = useState<InvitedRole>('specialist');
  const [email, setEmail] = useState('');
  const [centerName, setCenterName] = useState(workspace.name);
  const [invitation, setInvitation] = useState<{ code: string; expiresAt: number; role: InvitedRole; email: string }>();
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const codeInput = useRef<HTMLInputElement>(null);

  async function refresh() {
    setLoading(true);
    try {
      setMembers(await listProfiles());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (online) void refresh();
  }, [online]);
  useEffect(() => { setCenterName(workspace.name); }, [workspace.name]);

  async function save(action: () => Promise<void>) {
    setPending(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    await save(async () => {
      await renameWorkspace(workspace.id, centerName.trim());
      setMessage('Nombre del centro actualizado.');
    });
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    await save(async () => {
      const recipient = email.trim();
      const entry = await createInvitation(role, recipient);
      setInvitation({ ...entry, role, email: recipient });
    });
  }

  async function revoke(member: TeamMember) {
    if (!window.confirm(`¿Retirar el acceso de ${member.name} a ${workspace.name}?`)) return;
    await save(async () => {
      await revokeWorkspaceMember(workspace.id, member.id);
      setMembers((current) => current.filter((entry) => entry.id !== member.id));
      setMessage('Se retiró el acceso a este centro.');
    });
  }

  async function copyCode() {
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation.code);
      setMessage('Código copiado.');
    } catch {
      codeInput.current?.focus();
      codeInput.current?.select();
      setMessage('El código está seleccionado. Cópialo para compartirlo.');
    }
  }

  return (
    <section className="panel padded profile-panel">
      <div className="section-heading">
        <div>
          <h2>Equipo del centro</h2>
          <p>Un código da acceso a los registros de este centro según el tipo de perfil.</p>
        </div>
        <button className="button small" type="button" onClick={() => { setError(''); void refresh(); }} disabled={!online || loading || pending}>
          {loading ? 'Actualizando…' : 'Actualizar lista'}
        </button>
      </div>
      <form className="profile-invite" onSubmit={(event) => void rename(event)}>
        <label>
          Nombre del centro
          <input value={centerName} onChange={(event) => setCenterName(event.target.value)}
            minLength={3} maxLength={100} required />
        </label>
        <button className="button" disabled={!online || pending || centerName.trim() === workspace.name}>Guardar nombre</button>
      </form>
      <ul className="profile-members">
        {members.map((member) => (
          <li key={member.id}>
            <div><strong>{member.name}</strong> <span>@{member.username} · {roleLabels[member.role]}</span></div>
            {member.revocable && (
              <button className="button small" type="button" disabled={!online || pending || loading}
                aria-label={`Retirar acceso de ${member.name}`} onClick={() => void revoke(member)}>
                Retirar acceso
              </button>
            )}
          </li>
        ))}
      </ul>
      <h3>{canInviteNurse ? 'Invitar al centro' : 'Invitar a un médico especialista'}</h3>
      <form className="profile-invite" onSubmit={(event) => void generate(event)}>
        {canInviteNurse && (
          <label>
            Tipo de perfil
            <select value={role} onChange={(event) => setRole(event.target.value as InvitedRole)}>
              <option value="specialist">{roleLabels.specialist}</option>
              <option value="nurse">{roleLabels.nurse}</option>
            </select>
          </label>
        )}
        <label>
          {role === 'specialist' ? 'Correo del médico' : 'Correo de enfermería'}
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)}
            maxLength={160} autoComplete="off" required />
        </label>
        <button className="button primary" disabled={!online || pending}>
          Generar código
        </button>
      </form>
      {invitation && (
        <div className="profile-code" role="region" aria-label="Código generado">
          <div className="profile-invite">
            <label>
              Código de acceso para {roleLabels[invitation.role].toLowerCase()}
              <input ref={codeInput} value={invitation.code} readOnly onFocus={(event) => event.currentTarget.select()} />
            </label>
            <button className="button" type="button" onClick={() => void copyCode()}>
              <Clipboard size={16} aria-hidden="true" /> Copiar código
            </button>
          </div>
          <p>Es de un solo uso, corresponde a {invitation.email} y vence el {date(new Date(invitation.expiresAt).toISOString())}. La persona lo ingresa en su perfil después de iniciar sesión.</p>
        </div>
      )}
      {message && <p className="profile-success" role="status">{message}</p>}
      <ErrorBox message={error} />
    </section>
  );
}
