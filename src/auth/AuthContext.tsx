import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Profile, Registration } from '@paso/contracts';
import {
  joinWorkspace, restore, selectWorkspace, signInWithPassword, signOut, signUp, syncStatus,
  synchronize, workspaceState,
} from '../lib/api';
const Context = createContext<ReturnType<typeof workspaceState> & {
  user: Profile | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (registration: Registration) => Promise<void>;
  logout: () => Promise<void>;
  selectWorkspace: typeof selectWorkspace;
  joinWorkspace: typeof joinWorkspace;
}>({
  user: null, loading: true, workspace: null, workspaces: [], homeWorkspaceId: null,
  login: async () => {}, register: async () => {}, logout: async () => {},
  selectWorkspace, joinWorkspace,
});
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null),
    [loading, setLoading] = useState(true);
  const [workspaces, setWorkspaces] = useState(workspaceState);
  useEffect(() => {
    let mounted = true;
    const centers = () => setWorkspaces(workspaceState());
    window.addEventListener('paso-workspaces', centers);
    centers();
    restore()
      .catch(() => null)
      .then((profile) => { if (mounted) setUser(profile); })
      .finally(() => { if (mounted) setLoading(false); });
    const expire = () => setUser(null);
    window.addEventListener('session-expired', expire);
    return () => {
      mounted = false;
      window.removeEventListener('session-expired', expire);
      window.removeEventListener('paso-workspaces', centers);
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    const refresh = () => { void synchronize(); };
    const foreground = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = window.setInterval(foreground, 20_000);
    for (const event of ['online', 'offline', 'paso-foreground', 'focus'])
      window.addEventListener(event, refresh);
    document.addEventListener('visibilitychange', foreground);
    return () => {
      window.clearInterval(timer);
      for (const event of ['online', 'offline', 'paso-foreground', 'focus'])
        window.removeEventListener(event, refresh);
      document.removeEventListener('visibilitychange', foreground);
    };
  }, [user]);
  async function login(identifier: string, password: string) {
    setUser(await signInWithPassword(identifier, password));
  }
  async function register(registration: Registration) {
    setUser(await signUp(registration));
  }
  async function logout() {
    if (syncStatus().pending && !window.confirm(
      'Hay cambios guardados en este dispositivo. Se enviarán cuando vuelvas a iniciar sesión con este perfil. ¿Cerrar sesión?',
    )) return;
    await signOut();
    setUser(null);
  }
  return <Context.Provider value={{
    user, loading, login, register, logout, ...workspaces, selectWorkspace, joinWorkspace,
  }}>{children}</Context.Provider>;
}
export const useAuth = () => useContext(Context);
