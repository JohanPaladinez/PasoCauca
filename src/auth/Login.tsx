import { useRef, useState, type FormEvent } from 'react';
import { BookOpen, Check, ClipboardCheck, Download, Eye, EyeOff, Footprints, HeartPulse, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { publicRegistrationRoles, roleLabels, usernameSchema } from '@paso/contracts';
import { useAuth } from './AuthContext';
import { ErrorBox } from '../components/ui';
import { android, apkDownloadPath } from '../lib/api';
export function Login() {
  const { login, register } = useAuth();
  const [creating, setCreating] = useState(false),
    [identifier, setIdentifier] = useState(''),
    [name, setName] = useState(''),
    [username, setUsername] = useState(''),
    [email, setEmail] = useState(''),
    [mode, setMode] = useState<(typeof publicRegistrationRoles)[number]>('nurse'),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const validatedUsername = usernameSchema.safeParse(username);
  const normalizedUsername = validatedUsername.success ? validatedUsername.data : '';
  const usernameError = usernameTouched && !validatedUsername.success
    ? validatedUsername.error.issues[0].message
    : '';
  const usernamePreview = !!normalizedUsername && username !== normalizedUsername;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (creating && !validatedUsername.success) {
      setUsernameTouched(true);
      usernameInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      if (creating) await register({ name, username: normalizedUsername, email, password, mode });
      else await login(identifier, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function switchMode() {
    setCreating(!creating);
    setPassword('');
    setShowPassword(false);
    setUsernameTouched(false);
    setError('');
  }
  return (
    <div className="login-page login-redesign">
      <section className="login-story">
        <div className="brand light">
          <span className="brand-icon">
            <Footprints size={27} />
          </span>
          <div>
            Paso Clínico<small>CUIDADO QUE ACOMPAÑA</small>
          </div>
        </div>
        <div className="login-story-content">
          <span className="pill">SALUD PRIMARIA · CAUCA</span>
          <h1>
            Un paso a tiempo.
            <br />
            <span>Un cuidado mejor.</span>
          </h1>
          <p>
            Una valoración organizada para acompañar el cuidado del pie en personas con diabetes.
          </p>
          <div className="login-care-card">
            <div className="login-care-heading">
              <span className="login-care-icon"><Footprints size={28} strokeWidth={1.5} /></span>
              <div><small>UNA MIRADA INTEGRAL</small><h3>Cada detalle cuenta.</h3></div>
              <HeartPulse className="login-care-pulse" size={28} strokeWidth={1.4} aria-hidden="true" />
            </div>
            <div className="login-domains">
              {['Piel y uñas', 'Sensibilidad', 'Circulación', 'Movimiento'].map((domain) => (
                <span key={domain}><Check size={14} aria-hidden="true" />{domain}</span>
              ))}
            </div>
            <div className="login-care-caption"><span />Cuatro dominios conectados en una valoración.</div>
          </div>
          <div className="login-benefits">
            <span><BookOpen size={18} />Evidencia a mano</span>
            <span><ClipboardCheck size={18} />Seguimiento organizado</span>
          </div>
        </div>
        <footer>Prototipo académico · Universidad del Cauca</footer>
      </section>
      <section className="login-form-side">
        <div className="login-form">
          <div className="login-access-icon"><LockKeyhole size={23} strokeWidth={1.7} /></div>
          <h2>{creating ? 'Crea tu perfil' : 'Inicia sesión'}</h2>
          <p>{creating ? 'Registra tu perfil para empezar en Paso Clínico.' : 'Ingresa para consultar y registrar valoraciones.'}</p>
          <form onSubmit={submit} aria-label={creating ? 'Registro de perfil' : 'Inicio de sesión'}>
            {creating ? (
              <>
                <label>
                  Tipo de perfil
                  <select value={mode} onChange={(e) => {
                    const selectedRole = publicRegistrationRoles.find((role) => role === e.target.value);
                    if (selectedRole) setMode(selectedRole);
                    setError('');
                  }}>
                    {publicRegistrationRoles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
                  </select>
                </label>
                <label>Nombre completo
                  <span className="login-input-wrap"><UserRound size={18} aria-hidden="true" />
                    <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required minLength={3} maxLength={120} />
                  </span>
                </label>
                <div className="login-field">
                  <label htmlFor="registration-username">Nombre de usuario</label>
                  <p className="login-field-note" id="registration-username-hint">
                    Elige de 3 a 32 caracteres para iniciar sesión, como <strong>ana.perez</strong>.
                  </p>
                  <div className="login-input-wrap"><UserRound size={18} aria-hidden="true" />
                    <input id="registration-username" ref={usernameInput} autoComplete="username" autoCapitalize="none"
                      spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)}
                      onBlur={() => { if (username) setUsernameTouched(true); }}
                      aria-invalid={!!usernameError}
                      aria-describedby={`registration-username-hint${usernamePreview ? ' registration-username-preview' : ''}${usernameError ? ' registration-username-error' : ''}`}
                      required maxLength={120} />
                  </div>
                  {usernamePreview && <p className="login-field-note" id="registration-username-preview">
                    Tu usuario quedará como <strong>{normalizedUsername}</strong>.
                  </p>}
                  {usernameError && <p className="login-field-note is-error" id="registration-username-error" role="alert">
                    {usernameError}
                  </p>}
                </div>
                <label>Correo electrónico
                  <span className="login-input-wrap"><Mail size={18} aria-hidden="true" />
                    <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={160} />
                  </span>
                </label>
              </>
            ) : (
              <label>Nombre de usuario o correo
                <span className="login-input-wrap"><UserRound size={18} aria-hidden="true" /><input
                  autoComplete="username" autoCapitalize="none" spellCheck={false}
                  value={identifier} onChange={(e) => setIdentifier(e.target.value)} required maxLength={160}
                /></span>
              </label>
            )}
            <label>
              Contraseña
              <span className="login-input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input
                type={showPassword ? 'text' : 'password'}
                autoComplete={creating ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required minLength={creating ? 12 : undefined} maxLength={128}
              /><button className="login-password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>
            </label>
            {creating && <small className="login-hint">Usa una contraseña de al menos 12 caracteres.</small>}
            <ErrorBox message={error} />
            <button className="button primary full" disabled={busy}>
              {busy ? (creating ? 'Creando perfil…' : 'Ingresando…') : (creating ? 'Crear perfil' : 'Iniciar sesión')}
            </button>
          </form>
          <div className="login-mode">
            <span>{creating ? '¿Ya tienes un perfil?' : '¿Primera vez en Paso Clínico?'}</span>
            <button className="text-link" type="button" disabled={busy} onClick={switchMode}>
              {creating ? 'Volver al inicio de sesión' : 'Crear un perfil'}
            </button>
          </div>
          {!android && !creating && (
            <a className="button full login-download" href={apkDownloadPath} download>
              <Download size={16} aria-hidden="true" /> Descargar APK para Android
            </a>
          )}
          <div className="login-security">
            <ShieldCheck size={18} />
            <span>
              Datos ficticios para demostración académica.
              <br />
              Requiere validación antes de uso asistencial.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
