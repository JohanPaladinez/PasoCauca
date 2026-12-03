import { ApiError } from '../shared/api-error';
import { loginSchema, normalizeUsername, registrationSchema, type Profile } from '../shared/contracts';
import type { SignedIn } from '../shared/sync';
import type { Database } from './bindings';

const DAY = 86_400_000;
const encode = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
const random = (length: number) => hex(crypto.getRandomValues(new Uint8Array(length)));
const unhex = (value: string) => Uint8Array.from(value.match(/../g) ?? [], (pair) => parseInt(pair, 16));
const sha256 = async (value: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encode.encode(value))));
export const fingerprint = sha256;
export const adminProfile = {
  id: '52f3075f-ecbe-4667-8149-6d5d8df8b5ce',
  name: 'Diego Lopez',
  username: 'diego.lopez',
  email: '',
  role: 'admin',
} as const;
const adminWorkspace = '82028222-b9a0-471c-ae72-284a6cbda0e4';
const adminEmail = 'administracion+52f3075f@pasoclinico.invalid';

interface Account extends Profile {
  workspace_id: string;
  password_salt: string;
  password_hash: string;
}
export interface Actor {
  profile: Profile;
  workspaceId: string;
}

function publicProfile({ id, name, username, email, role }: Profile): Profile {
  if (id === adminProfile.id && role === 'admin') return { ...adminProfile };
  return { id, name, username, email, role };
}

async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encode.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt: unhex(salt),
    iterations: 100_000,
  }, key, 256)));
}

function equals(a: string, b: string) {
  let different = a.length ^ b.length;
  for (let index = 0; index < a.length; index++) different |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return different === 0;
}

export async function limit(db: Database, request: Request, purpose: string, maximum: number) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const now = Date.now();
  const key = await sha256(purpose + '|' + ip);
  const row = await db.prepare(`
    INSERT INTO auth_attempts (key, attempt_count, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET
      attempt_count = CASE WHEN expires_at <= ? THEN 1 ELSE attempt_count + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    RETURNING attempt_count
  `).bind(key, now + 900_000, now, now).first<{ attempt_count: number }>();
  if ((row?.attempt_count ?? 0) > maximum)
    throw new ApiError('Demasiados intentos. Espera unos minutos y vuelve a intentar.', 429);
  // Keep expired rows bounded without relying on an external cleanup job.
  await db.prepare(`DELETE FROM auth_attempts WHERE key IN (
    SELECT key FROM auth_attempts WHERE expires_at < ? LIMIT 20
  )`).bind(now).run();
}

async function issue(db: Database, account: Profile): Promise<SignedIn> {
  const token = random(32);
  const now = Date.now();
  const expiresAt = now + 14 * DAY;
  await db.batch([
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(await sha256(token), account.id, expiresAt),
    db.prepare('DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at < ? LIMIT 20)').bind(now),
  ]);
  return { profile: publicProfile(account), token, expiresAt };
}

export async function register(db: Database, request: Request, data: unknown) {
  if (data && typeof data === 'object' && 'mode' in data && data.mode === 'admin')
    throw new ApiError('El registro público está disponible para Enfermería y Médico especialista.', 403);
  const input = registrationSchema.parse(data);
  const { name, username, email, password, mode, invitation } = input;
  if (invitation || mode === 'invite')
    throw new ApiError('Primero crea tu perfil. Luego agrega el código desde tu cuenta.', 400);
  if (username === adminProfile.username || email === adminEmail)
    throw new ApiError('Elige otro nombre de usuario o correo.', 409);
  await limit(db, request, 'register', 20);
  const now = Date.now();
  const id = crypto.randomUUID();
  const salt = random(16);
  const hash = await passwordHash(password, salt);
  try {
    const workspaceId = crypto.randomUUID();
    await db.batch([
      db.prepare('INSERT INTO workspaces (id, created_at) VALUES (?, ?)').bind(workspaceId, now),
      db.prepare(`INSERT INTO profiles
        (id, workspace_id, name, username, email, role, password_salt, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, workspaceId, name, username, email, mode, salt, hash, now),
    ]);
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed'))
      throw new ApiError('Ese usuario o correo ya está registrado. Elige otro o inicia sesión.', 409);
    throw error;
  }
  const account = await db.prepare('SELECT id, name, username, email, role FROM profiles WHERE id = ?')
    .bind(id).first<Profile>();
  if (!account) throw new ApiError('No se pudo recuperar el perfil. Intenta iniciar sesión.', 500);
  return issue(db, account);
}

async function ensureAdmin(db: Database, salt: string, hash: string) {
  const now = Date.now();
  await db.batch([
    db.prepare('INSERT INTO workspaces (id, created_at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING')
      .bind(adminWorkspace, now),
    db.prepare(`INSERT INTO profiles
      (id, workspace_id, name, username, email, role, password_salt, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .bind(adminProfile.id, adminWorkspace, adminProfile.name, 'admin:' + adminProfile.id,
        adminEmail, adminProfile.role, salt, hash, now),
  ]);
}

export async function login(db: Database, request: Request, data: unknown, adminCredential?: string) {
  const { identifier, password } = loginSchema.parse(data);
  await limit(db, request, 'login', 50);
  const username = normalizeUsername(identifier);
  if (username === adminProfile.username) {
    await limit(db, request, 'admin_login', 8);
    const configured = /^([a-f0-9]{32}):([a-f0-9]{64})$/.exec(adminCredential ?? '');
    if (configured) {
      const [, salt, hash] = configured;
      if (equals(await passwordHash(password, salt), hash)) {
        await ensureAdmin(db, salt, hash);
        return issue(db, adminProfile);
      }
    }
  }
  const account = await db.prepare(
    "SELECT * FROM profiles WHERE role <> 'admin' AND (email = ? OR username = ?)",
  ).bind(identifier.toLowerCase(), username).first<Account>();
  const actual = await passwordHash(password, account?.password_salt ?? '00000000000000000000000000000000');
  if (!equals(actual, account?.password_hash ?? '0'.repeat(64)) || !account)
    throw new ApiError('Usuario, correo o contraseña incorrectos.', 401);
  return issue(db, account);
}

async function sessionKey(request: Request) {
  const raw = request.headers.get('Authorization') ?? '';
  const token = /^Bearer ([a-f0-9]{64})$/.exec(raw)?.[1];
  if (!token) throw new ApiError('Inicia sesión para continuar.', 401);
  return sha256(token);
}

export async function authenticate(db: Database, request: Request): Promise<Actor> {
  const key = await sessionKey(request);
  const account = await db.prepare(`SELECT p.id, p.workspace_id, p.name, p.username, p.email, p.role
    FROM sessions s JOIN profiles p ON s.profile_id = p.id
    WHERE s.token_hash = ? AND s.expires_at > ? AND (p.role <> 'admin' OR p.id = ?)`)
    .bind(key, Date.now(), adminProfile.id).first<Profile & { workspace_id: string }>();
  if (!account) throw new ApiError('La sesión venció. Vuelve a iniciar sesión.', 401);
  return { profile: publicProfile(account), workspaceId: account.workspace_id };
}

export async function logout(db: Database, request: Request) {
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sessionKey(request)).run();
  return { ok: true };
}
