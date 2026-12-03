import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
export function useResource<T>(path: string) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    let current = true;
    const refresh = () => {
      // Refresh silently so a background sync does not interrupt an open form.
      void api<T>(path).then((next) => { if (current) setData(next); }).catch(() => undefined);
    };
    window.addEventListener('data-changed', refresh);
    return () => { current = false; window.removeEventListener('data-changed', refresh); };
  }, [path]);
  return { data, setData, error, loading, reload };
}
export function date(value: string) {
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Bogota',
  }).format(new Date(value));
}
export function age(value: string) {
  const birth = new Date(value + 'T12:00:00Z'),
    now = new Date();
  let n = now.getFullYear() - birth.getFullYear();
  if (
    now.getMonth() < birth.getMonth() ||
    (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())
  )
    n--;
  return n;
}
