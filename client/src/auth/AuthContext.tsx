import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, refreshAccessToken, setAccessToken, setSessionExpiredHandler } from '../api/client';

export interface User {
  id: number;
  name: string;
  email: string;
  roleId: number;
  roleName: string;
  permissions: string[];
}

export interface CompanySettings {
  name: string;
  stateCode: string;
  stateName: string;
  features: string[];
  availableFeatures: { key: string; label: string; description: string }[];
  [k: string]: unknown;
}

interface AuthState {
  user: User | null;
  ready: boolean;
  settings: CompanySettings | undefined;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setSession: (token: string, user: User) => void;
  /** true if the user has any of the given permissions */
  can: (...perms: string[]) => boolean;
  hasFeature: (key: string) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  const setSession = useCallback((token: string, u: User) => {
    setAccessToken(token);
    setUser(u);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    // Restore the session from the refresh cookie on page load.
    refreshAccessToken()
      .then(async (token) => {
        if (token) setUser((await api.get('/auth/me')).data);
      })
      .finally(() => setReady(true));
  }, []);

  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/settings')).data as CompanySettings,
    enabled: !!user,
    staleTime: 60_000,
  });

  const value = useMemo<AuthState>(
    () => ({
      user,
      ready,
      settings: settingsQ.data,
      setSession,
      login: async (email, password) => {
        const r = await api.post('/auth/login', { email, password });
        setSession(r.data.accessToken, r.data.user);
      },
      logout: async () => {
        await api.post('/auth/logout').catch(() => undefined);
        setAccessToken(null);
        setUser(null);
        qc.clear();
      },
      can: (...perms) => !!user && (user.permissions.includes('*') || perms.some((p) => user.permissions.includes(p))),
      hasFeature: (key) => !!settingsQ.data?.features?.includes(key),
    }),
    [user, ready, settingsQ.data, setSession, qc],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
