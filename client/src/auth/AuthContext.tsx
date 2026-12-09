import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, refreshAccessToken, setAccessToken, setMaintenanceHandler, setSessionExpiredHandler, setViewAsMode } from '../api/client';

export interface User {
  id: number;
  name: string;
  email: string;
  roleId: number;
  roleName: string;
  permissions: string[];
  /** Set in a view-as tab: the super admin who is viewing as this user. */
  impersonatorId?: number;
}

export interface CompanySettings {
  name: string;
  stateCode: string;
  stateName: string;
  features: string[];
  availableFeatures: { key: string; label: string; description: string }[];
  announcement?: string | null;
  announcementLevel?: 'info' | 'warning' | null;
  maintenanceMode?: boolean;
  [k: string]: unknown;
}

/** What signing in returns: done, or waiting for the two-step code. */
export type LoginResult = { done: true } | { done: false; ticket: string };

interface AuthState {
  user: User | null;
  ready: boolean;
  settings: CompanySettings | undefined;
  /** Message to show while the system is in maintenance mode (non-super admins only). */
  maintenance: string | null;
  login: (email: string, password: string, portal?: 'erp' | 'superadmin') => Promise<LoginResult>;
  loginWithCode: (ticket: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  setSession: (token: string, user: User) => void;
  /** true if the user has any of the given permissions */
  can: (...perms: string[]) => boolean;
  hasFeature: (key: string) => boolean;
  /** Ends a view-as session (closes the tab when it can). */
  endViewAs: () => void;
}

const Ctx = createContext<AuthState | null>(null);

/** The portal hands a view-as session to a new tab through localStorage, once; the tab keeps it in sessionStorage. */
export const VIEW_AS_HANDOFF = 'erp.viewAs.handoff';
const VIEW_AS = 'erp.viewAs';

function takeViewAs(): { accessToken: string; user: User } | null {
  const handoff = localStorage.getItem(VIEW_AS_HANDOFF);
  if (handoff && new URLSearchParams(window.location.search).has('viewAs')) {
    localStorage.removeItem(VIEW_AS_HANDOFF);
    sessionStorage.setItem(VIEW_AS, handoff);
    window.history.replaceState(null, '', window.location.pathname);
  }
  const v = sessionStorage.getItem(VIEW_AS);
  try {
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [maintenance, setMaintenance] = useState<string | null>(null);
  const qc = useQueryClient();

  const setSession = useCallback((token: string, u: User) => {
    setAccessToken(token);
    setUser(u);
    setMaintenance(null);
  }, []);

  const endViewAs = useCallback(() => {
    sessionStorage.removeItem(VIEW_AS);
    setViewAsMode(false);
    setAccessToken(null);
    window.close();
    // If the browser keeps the tab open, go back to the signed-in user's own session.
    window.location.href = '/';
  }, []);

  useEffect(() => {
    setMaintenanceHandler((m) => setMaintenance(m));
    const viewAs = takeViewAs();
    if (viewAs) {
      setViewAsMode(true);
      setAccessToken(viewAs.accessToken);
      setSessionExpiredHandler(() => {
        sessionStorage.removeItem(VIEW_AS);
        setViewAsMode(false);
        setAccessToken(null);
        setUser(null);
        alert('The view-as session has ended.');
        window.location.href = '/';
      });
      api
        .get('/auth/me')
        .then((r) => setUser(r.data))
        .catch(() => sessionStorage.removeItem(VIEW_AS))
        .finally(() => setReady(true));
      return;
    }
    setSessionExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    // Restore the session from the refresh cookie on page load.
    refreshAccessToken()
      .then(async (token) => {
        if (token) setUser((await api.get('/auth/me')).data);
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/settings')).data as CompanySettings,
    enabled: !!user,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000, // picks up a new announcement without a reload
  });

  const value = useMemo<AuthState>(
    () => ({
      user,
      ready,
      maintenance,
      settings: settingsQ.data,
      setSession,
      login: async (email, password, portal = 'erp') => {
        const r = await api.post('/auth/login', { email, password, portal });
        if (r.data.twoFactor) return { done: false, ticket: r.data.ticket };
        setSession(r.data.accessToken, r.data.user);
        return { done: true };
      },
      loginWithCode: async (ticket, code) => {
        const r = await api.post('/auth/login/2fa', { ticket, code });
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
      endViewAs,
    }),
    [user, ready, maintenance, settingsQ.data, setSession, qc, endViewAs],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
