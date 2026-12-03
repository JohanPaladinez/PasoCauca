import { z } from 'zod';
import { ApiError } from '../shared/api-error';
import { operationSchema } from '../shared/sync';
import { authenticate, login, logout, register } from './accounts';
import { fetchVideo, mutate, snapshot, storeVideo } from './records';
import { authorizeWorkspace, directory, invite, joinCenter, members, renameCenter, revoke } from './workspaces';
import type { Env, Execution } from './bindings';

declare const ASSETS: Record<string, { mime: string; base64: string; etag: string; size: number }>;
const androidOrigin = 'https://appassets.androidplatform.net';
const csp = "default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: https://multimediaext.sergas.es; frame-src https://www.youtube-nocookie.com; form-action 'self'";

function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

async function body(request: Request, max: number): Promise<unknown> {
  if (Number(request.headers.get('Content-Length')) > max)
    throw new ApiError('El envío supera el tamaño permitido.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError('Faltan los datos de la solicitud.', 400);
  const decoder = new TextDecoder();
  let length = 0, text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > max) {
        void reader.cancel();
        throw new ApiError('El envío supera el tamaño permitido.', 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof SyntaxError) throw new ApiError('Los datos enviados no son válidos.', 400);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function api(request: Request, url: URL, env: Env, context: Execution) {
  const path = url.pathname;
  const method = request.method;
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (method === 'GET' && path === '/api/status') {
    await env.DB.prepare('SELECT id FROM workspaces LIMIT 1').first();
    return json({ ok: true });
  }
  if (method === 'POST' && path === '/api/auth/register') return json(await register(env.DB, request, await body(request, 4096)), 201);
  if (method === 'POST' && path === '/api/auth/login')
    return json(await login(env.DB, request, await body(request, 4096), env.PASO_ADMIN_CREDENTIAL));
  if (method === 'POST' && path === '/api/auth/logout') return json(await logout(env.DB, request));
  const authenticated = await authenticate(env.DB, request);
  if (method === 'GET' && path === '/api/workspaces') return json(await directory(env.DB, authenticated));
  if (method === 'POST' && path === '/api/workspaces/join') {
    const { code } = z.object({
      code: z.string().trim().regex(/^[\da-f]{20}$/i, 'Verifica el código de 20 caracteres que te compartió el centro.'),
    }).strict().parse(await body(request, 4096));
    return json(await joinCenter(env.DB, request, authenticated, code));
  }
  const workspacePath = /^\/api\/workspaces\/([\w-]+)(?:\/members\/([\w-]+))?$/.exec(path);
  if (workspacePath) {
    const [, workspaceId, profileId] = workspacePath;
    const scoped = await authorizeWorkspace(env.DB, authenticated, workspaceId);
    if (method === 'PATCH' && !profileId) {
      const { name } = z.object({
        name: z.string().trim().min(3, 'Escribe el nombre del centro.').max(120),
      }).strict().parse(await body(request, 4096));
      return json(await renameCenter(env.DB, scoped, name));
    }
    if (method === 'DELETE' && profileId) return json(await revoke(env.DB, scoped, profileId));
  }
  const actor = await authorizeWorkspace(
    env.DB,
    authenticated,
    request.headers.get('X-Workspace-Id') ?? authenticated.workspaceId,
  );
  if (method === 'GET' && path === '/api/snapshot') {
    const current = url.searchParams.get('revision');
    return json(await snapshot(env.DB, actor, current === null ? -1 : Number(current)));
  }
  if (method === 'GET' && path === '/api/profiles') return json(await members(env.DB, actor));
  if (method === 'POST' && path === '/api/profiles/invitations') {
    const { role, email } = z.object({
      role: z.enum(['nurse', 'specialist']),
      email: z.string({ required_error: 'Escribe el correo del perfil que vas a invitar.' })
        .trim().toLowerCase().email('Escribe un correo válido.').max(160),
    }).strict().parse(await body(request, 4096));
    return json(await invite(env.DB, actor, role, email), 201);
  }
  if (method === 'POST' && path === '/api/operations') {
    const operation = operationSchema.parse(await body(request, 3_600_000));
    const { path: name, method: action } = operation;
    const match = {
      POST: /^\/(?:patients|assessments|contacts|content\/articles|manage\/videos|assessments\/[\w-]+\/reviews)$/,
      PATCH: /^\/(?:patients\/[\w-]+|contacts\/[\w-]+|content\/articles\/[\w-]+|content\/policy|manage\/matrix|manage\/videos\/[\w-]+)$/,
      DELETE: /^\/(?:patients|contacts|manage\/videos)\/[\w-]+$/,
    }[action].test(name);
    if (!match) throw new ApiError('Operación no disponible.', 404);
    return json(await mutate(env, context, actor, operation));
  }
  const video = /^\/api\/videos\/([\w-]{1,64})$/.exec(path);
  if (video && method === 'GET') return fetchVideo(env, actor, video[1]);
  if (video && method === 'PUT') return json(await storeVideo(env, context, actor, video[1], request));
  throw new ApiError('Función no encontrada.', 404);
}

function staticAsset(request: Request, path: string) {
  const route = path === '/' ? '/index.html' : path;
  const asset = Object.hasOwn(ASSETS, route) ? ASSETS[route] : undefined;
  if (!asset || !['GET', 'HEAD'].includes(request.method)) return new Response('Página no encontrada.', { status: 404 });
  const headers = new Headers({
    'Cache-Control': route.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'Content-Security-Policy': csp,
    'Content-Type': asset.mime,
    'ETag': asset.etag,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  if (route === '/descargar/Paso-Clinico.apk') {
    headers.set('Content-Disposition', 'attachment; filename="Paso-Clinico.apk"');
    headers.set('Content-Length', String(asset.size));
  }
  if (request.headers.get('If-None-Match') === asset.etag) return new Response(null, { status: 304, headers });
  const bytes = request.method === 'HEAD' ? null : Uint8Array.from(atob(asset.base64), (byte) => byte.charCodeAt(0));
  return new Response(bytes, { headers });
}

export default {
  async fetch(request: Request, env: Env, context: Execution) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return staticAsset(request, url.pathname);
    let response: Response;
    try {
      response = await api(request, url, env, context);
    } catch (error) {
      if (error instanceof ApiError) response = json({ message: error.message }, error.status);
      else if (error instanceof z.ZodError) response = json({ message: error.issues.map((issue) => issue.message).join(' ') }, 400);
      else {
        console.error('Paso Clínico API', url.pathname, error instanceof Error ? error.name : 'UnknownError');
        response = json({ message: 'La base de datos no está disponible en este momento. Intenta de nuevo.' }, 503);
      }
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    headers.set('Vary', 'Origin');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (request.headers.get('Origin') === androidOrigin) {
      headers.set('Access-Control-Allow-Origin', androidOrigin);
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Record-Version, X-Workspace-Id');
      headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      headers.set('Access-Control-Max-Age', '600');
    }
    return new Response(response.body, { status: response.status, headers });
  },
};
