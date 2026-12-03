import { useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  ChevronRight,
  ClipboardList,
  CloudUpload,
  Footprints,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { roleLabels } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { syncStatus, synchronize, type SyncStatus } from '../lib/api';
import { ErrorBox } from './ui';
export function Layout() {
  const { user, logout, workspace, workspaces, selectWorkspace } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [{ online, pending, syncing, syncedAt, error: syncError }, setStatus] = useState(syncStatus),
    [open, setOpen] = useState(false),
    [changingCenter, setChangingCenter] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const read = (event: Event) => setStatus((event as CustomEvent<SyncStatus>).detail);
    window.addEventListener('paso-sync', read);
    setStatus(syncStatus());
    return () => window.removeEventListener('paso-sync', read);
  }, []);
  if (!user) return null;
  const specialist = user.role === 'specialist';
  const clinicalLinks = user.role === 'admin'
    ? [{ to: '/admin', icon: Settings2, label: 'Administración', end: false }]
    : [
        { to: '/', icon: LayoutDashboard, label: 'Resumen', end: true },
        { to: '/patients', icon: Users, label: 'Pacientes', end: false },
        {
          to: '/assessments',
          icon: ClipboardList,
          label: specialist ? 'Revisión clínica' : 'Valoraciones',
          end: false,
        },
        ...(user.role === 'nurse'
          ? [
              { to: '/directory', icon: BookOpen, label: 'Tamizaje', end: false },
              { to: '/contacts', icon: Stethoscope, label: 'Directorio médico', end: false },
            ]
          : []),
      ];

  async function changeCenter(id: string) {
    if (!id || id === workspace?.id) return;
    setChangingCenter(true);
    setError('');
    if (pathname !== '/profiles' && pathname !== '/') navigate('/', { replace: true });
    try {
      await selectWorkspace(id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setChangingCenter(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <Link to="/" className="brand">
          <span className="brand-icon">
            <Footprints size={25} />
          </span>
          <div>
            Paso Clínico<small>DIABETES · CAUCA</small>
          </div>
        </Link>
        <div className="workspace-label">{workspace ? 'ESPACIO CLÍNICO' : 'CUENTA'}</div>
        <nav aria-label="Navegación principal">
          {workspace && clinicalLinks.map(({ to, icon: Icon, label, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}>
              <Icon size={19} />
              <span>{label}</span>
              <ChevronRight size={14} className="nav-arrow" />
            </NavLink>
          ))}
          <NavLink to="/profiles" onClick={() => setOpen(false)}>
            <UserRound size={19} />
            <span>{user.role === 'specialist' ? 'Mi perfil' : 'Perfiles'}</span>
            <ChevronRight size={14} className="nav-arrow" />
          </NavLink>
        </nav>
        {workspace && user.role === 'nurse' && (
          <div className="sidebar-help">
            <div className="tiny-icon">
              <ShieldCheck size={20} />
            </div>
            <h4>
              El cuidado empieza
              <br />
              por la prevención.
            </h4>
            <p>Consulta información de prevención y seguimiento.</p>
            <Link to="/directory">
              Abrir tamizaje <ChevronRight size={14} />
            </Link>
          </div>
        )}
        <div className="sidebar-bottom">
          <span className="status-dot" /> Prototipo académico{' '}
          <small>v0.1 · Datos de demostración</small>
        </div>
      </aside>
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-context">
            <button
              className="icon-button mobile-menu"
              onClick={() => setOpen(!open)}
              aria-label="Abrir menú"
            >
              <Menu size={22} />
            </button>
            <div className="active-center">
              <Building2 size={19} aria-hidden="true" />
              {workspaces.length > 1 && pathname !== '/assessments/new' ? (
                <select aria-label="Centro de salud activo" value={workspace?.id ?? ''}
                  disabled={changingCenter || (specialist && !online)}
                  onChange={(event) => void changeCenter(event.target.value)}>
                  <option value="" disabled>Elige un centro</option>
                  {workspaces.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
                </select>
              ) : (
                <strong title={workspace?.name}>{workspace?.name ?? 'Centros de salud'}</strong>
              )}
            </div>
          </div>
          <div className="topbar-actions">
            <span className={`connection ${online ? '' : 'disconnected'}`}>
              {online ? <Wifi size={15} /> : <WifiOff size={15} />}
              <span>{online ? 'En línea' : 'Sin conexión'}</span>
            </span>
            <div className="user-avatar">{user.name.slice(0, 1)}</div>
            <div className="user-info">
              <strong>{user.name.split(' · ')[0]}</strong>
              <small>{roleLabels[user.role]}</small>
            </div>
            <button
              className="icon-button"
              aria-label="Cerrar sesión"
              onClick={() => void logout().catch((e) => setError(e.message))}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main id="main-content">
          {!specialist && workspace && (pending > 0 || !online || syncError) && (
            <div className="sync-banner" role="status">
              <CloudUpload size={20} />
              <span>
                {pending
                  ? `${pending} ${pending === 1 ? 'cambio pendiente' : 'cambios pendientes'}. ${online ? 'Guardados en este dispositivo.' : 'Se enviarán al recuperar la conexión.'}`
                  : online ? 'La sincronización necesita atención.' : 'Puedes guardar cambios en este dispositivo sin conexión.'}
              </span>
              <button
                className="button small"
                disabled={!navigator.onLine || syncing}
                onClick={() => void synchronize()}
              >
                {syncing ? 'Enviando…' : 'Sincronizar'}
              </button>
            </div>
          )}
          <ErrorBox message={error || syncError} />
          <Outlet context={{ online }} />
        </main>
        <footer className="app-footer">
          <span>
            <Footprints size={14} /> Paso Clínico · Cauca
          </span>
          <span>
            <Check size={13} />
            {online && !pending && syncedAt ? 'Sincronizado · Datos ficticios' : 'Demostración académica con datos ficticios'}
          </span>
        </footer>
      </div>
    </div>
  );
}
