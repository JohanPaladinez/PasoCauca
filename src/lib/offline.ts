// Prototype storage adapter. Session-scoped key, encrypted payloads, separate queue per user.
async function key(userId: string) {
  const name = `paso:key:${userId}`;
  let raw = sessionStorage.getItem(name);
  if (!raw) {
    raw = JSON.stringify(Array.from(crypto.getRandomValues(new Uint8Array(32))));
    sessionStorage.setItem(name, raw);
  }
  return crypto.subtle.importKey(
    'raw',
    new Uint8Array(JSON.parse(raw)),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function writeEncrypted(userId: string, name: string, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await key(userId),
    new TextEncoder().encode(JSON.stringify(value)),
  );
  localStorage.setItem(
    `paso:${name}:${userId}`,
    JSON.stringify({ iv: Array.from(iv), data: Array.from(new Uint8Array(encrypted)) }),
  );
}
export async function readEncrypted<T>(userId: string, name: string): Promise<T | null> {
  const raw = localStorage.getItem(`paso:${name}:${userId}`);
  if (!raw) return null;
  if (!sessionStorage.getItem(`paso:key:${userId}`)) return null;
  try {
    const { iv, data } = JSON.parse(raw);
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      await key(userId),
      new Uint8Array(data),
    );
    return JSON.parse(new TextDecoder().decode(clear)) as T;
  } catch {
    return null;
  }
}
export function clearEncrypted(userId: string, name: string) {
  localStorage.removeItem(`paso:${name}:${userId}`);
}
